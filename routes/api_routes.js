import express from "express";
import { analyze } from "../utils/cerebras.js";
import { parseFromLLM } from "json-llm-repair";
import { connectToDatabase, toId } from "../utils/db.js";
import s3Client from "../utils/s3.js";
import {DeleteObjectCommand} from "@aws-sdk/client-s3";

const router = express.Router();


router.post("/compose", async (req, res) => {
    console.log(req.body);

    const defaultInstruction = "a bass harmony sequence to complement the melody"
    // const instruction = "a midi sequence to harmonically complement the melody"

    try {

        const instruction = req.body.instruction !== "" ? req.body.instruction : defaultInstruction;
        const rawAIResponse = await analyze(instruction, req.body.midiData, true);
        console.log(rawAIResponse);
        const content = rawAIResponse.choices[0].message.content;
        console.log(content);
        // sanitize the response (in case there are unescaped tabs, which happens)
        const processed = parseFromLLM(content, {"mode": "repair"});
        console.log(processed);

        return res.json({
            "cerebras": processed
        });

    } catch (err) {
        if (err.status === 429) {
            console.error(err);
        } else {
            console.error(err);
        }
        return res.status(err.status === 429 ? 429 : 500).json({
            "cerebras": null,
            "error": err.message
        });
    }

});


router.get("/get/songlist", async (req, res) => {

    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);

    const songList = await dbInstance.collection("songs").aggregate([
        {
            "$sort": {
                "modified": -1
            }
        },
        {
            "$lookup": {
                "from": "users",
                "localField": "createdBy",
                "foreignField": "_id",
                "as": "creator"
            }
        },
        {
            "$unwind": "$creator"
        },
        {
            "$addFields": {
                "creator.userid": { "$toString": "$creator._id" }
            }
        },
        {
            "$project": {
                "creator._id": 0,
                "creator.password": 0
            }
        }
    ]).toArray();

    // don't cache song list so that back-button will get up-to-date list every time
    res.set("Cache-Control", "no-store");

    return res.json( {
        "songList": songList
    });

});


router.post("/save/song", async (req, res) => {
    if (!req.session.username) {
        return res.json({"result": "you're not logged in even!!"});
    }

    const { songInfo } = req.body;
    console.log(songInfo);

    // convert creator id to mongo Object
    songInfo.createdBy = toId(songInfo.createdBy);
    // also track creators ...
    for (const track of songInfo.tracks) {
        track.createdBy = toId(track.createdBy);
    }
    // TODO: chats are going to be posted via the API in future
    // also chat creators ...
    if (songInfo.chats) {
        for (const chat of songInfo.chats) {
            chat.createdBy = toId(chat.createdBy);
        }
    }

    // if songInfo contains songId already, remove chats since they are already on server
    if (songInfo.songId) delete songInfo.chats;

    console.log(songInfo.songId);
    const songId = songInfo.songId || crypto.randomUUID(); // Generate a 64-char token
    console.log(songId);
    songInfo.songId = songId;

    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);
    const saveResult = await dbInstance.collection("songs").updateOne(
        {
            "songId": songId
        },
        {
            "$set": {
                ...songInfo
            }
        },
        {
            "upsert": true
        }
    );
    console.log(saveResult);

    return res.json({
        "result": saveResult,
        "songId": songId
    });
});


router.delete("/delete/song", async (req, res) => {
    // TODO: implement this!!
    if (!req.session.username) {
        return res.json({"result": "you're not logged in even!!"});
    }

    const { songId } = req.query;

    // get list of tracks to delete on S3
    // check that tracks do not belong to any other song
    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);
    const song = await dbInstance.collection("songs").findOne({"songId": songId});
    console.log(song);

    const tracksAll = song.tracks.map(track => track.filename);
    console.log(tracksAll);

    // filter tracks by not belonging to any other song
    const conflicts = await dbInstance.collection("songs").find(
        {
            "songId": {
                "$ne": songId
            },
            "tracks.filename": {
                "$in": tracksAll
            }
        },
        {
            "projection": {
                "_id": 0,
                "songId": 1,
                "title": 1,
                "tracks.filename": 1,
            }
        }
    ).toArray();

    console.log(conflicts);
    const tracksToDelete = tracksAll.filter(track => !(track in conflicts));
    console.log(tracksToDelete);

    // delete tracks from S3
    await Promise.all(tracksToDelete.map(filename =>
        s3Client.send(new DeleteObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: `recordings/${filename}`,
        }))
    ));

    // delete song from mongo
    const deleteResult = await dbInstance.collection("songs").deleteOne(
        {
            "songId": songId
        }
    );
    console.log(deleteResult);

    // if delete successful, return json success
    return res.status(200).json({
        "result": "success",
        "deletedTracks": tracksToDelete,
        "deletedSongId": songId
    });

});


router.get("/get/chat", async (req, res) => {
    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);

    const { songId } = req.query;

    if (!songId) {
        return res.json({
            "message": "no songId",
            "chats": [],
            "songUsers": []
        })
    }

    const song = await dbInstance.collection("songs").findOne(
        {
            "songId": songId
        },
        {
            "projection": {
                "_id": 0,
                "chats": 1
            }
        }
    );

    const songUsersList = [...new Set([
        ...(song.chats?.map(c => c.createdBy.toString()) ?? [])
    ].filter(Boolean))].map(id => toId(id));

    // get object mapping userIds to user info
    const songUsersArray = await dbInstance.collection("users").find(
        {
            "_id": {
                "$in": songUsersList
            }
        },
        {
            "projection": {
                "password": 0
            }
        }
    ).toArray();

    const songUsers = Object.fromEntries(
        songUsersArray.map(({ _id, ...rest }) => [_id.toString(), rest])
    );

    return res.json({
        "chats": song.chats,
        "chatUsers": songUsers
    });
});


router.post("/post/chat", async (req, res) => {
    const { songId, userid, text, postTime } = req.body;

    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);

    const updateResult = await dbInstance.collection("songs").updateOne(
        {
            "songId": songId
        },
        {
            "$addToSet": {
                "chats": {
                    "createdBy": toId(userid),
                    "text": text,
                    "postTime": postTime
                }
            }
        }
    )

    console.log(`added chat to song ${songId}`);

    return res.status(200).json(updateResult);
});


router.get("/get/profile", async (req, res) => {
    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);

    const { userid } = req.query;

    const user = await dbInstance.collection("users").findOne(
        {
            "_id": toId(userid)
        },
        {
            "projection": {
                "password": 0
            }
        }
    );

    return res.status(200).json(user);
});


router.post("/update/profile", async (req, res) => {

    const { userid, ...rest } = req.body;

    if (userid !== req.session.userid) {
        return res.status(404).json({"error": "unauthorized user"});
    }

    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);
    const updateResult = await dbInstance.collection("users").updateOne(
        {
            "_id": toId(userid)
        },
        {
            "$set": rest
        }
    );

    return res.status(200).json({
        "message": "success",
        "update": rest,
        "userid": userid,
        "updateResult": updateResult
    });
});


export default router;
