import express from "express";
import crypto from "node:crypto";
import { connectToDatabase, toId } from "../utils/db.js";
import s3Client from "../utils/s3.js";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";

const router = express.Router();


router.get("/", async (req, res) => {
    if (req.session.username) {
        return res.redirect("/songlist");
    }
    return res.redirect("/login");
});


router.get("/songlist", async (req, res) => {
    if (!req.session.username) {
        return res.redirect("/");
    }

    // fetch songlist from Mongo
    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);
    // const songList = await dbInstance.collection("songs").find(
    //     {
    //     },
    //     {
    //         "_id": 1,
    //         "songId": 1,
    //         "title": 1,
    //         "createdBy": 1,
    //         "dateCreated": 1
    //     }
    // ).toArray();

    const songList = await dbInstance.collection("songs").aggregate([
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

    console.log(songList);

    // don't cache song list so that back-button will get up-to-date list every time
    res.set("Cache-Control", "no-store");

    return res.render("songlist", {
        "csrfToken": req.csrfToken(),
        "userid": req.session.userid,
        "username": req.session.username,
        "songList": songList
    });
    //return res.json({"username": req.session.username, "songs": [{"title": "phoenix"}, {"title": "time I get to"}]});
});


router.get("/song", async (req, res) => {
    if (!req.session.username) {
        return res.redirect("/");
    }
    const { songId } = req.query;
    console.log("requested song id", songId);

    let song;

    if (!songId) {
        song = {
            "songId": "",
            "title": `A song by ${req.session.username}`,
            "tracks": [],
            "bpm": 100,
            "timeSignature": 4,
            "createdBy": toId(req.session.userid),
            "creator": {
                "username": req.session.username,
                "userid": req.session.userid
            },
            "date": new Date()
        }
    } else {
        // fetch the song metadata from Mongo and load the song page
        const { dbInstance } = await connectToDatabase(process.env.DB_NAME);
        // song = await dbInstance.collection("songs").findOne({"songId": songId});
        // use an aggregation to get all user details for each track
        // (alternative would be to fetch users involved in the song
        //  and then map details into tracks --- would be more readable and cleaner)
        const songArray = await dbInstance.collection("songs").aggregate([
            {
                "$match": {
                    "songId": songId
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
            },
            {
                "$unwind": "$tracks"
            },
            {
                "$lookup": {
                    "from": "users",
                    "localField": "tracks.createdBy",
                    "foreignField": "_id",
                    "as": "tracks.creator"
                }
            },
            {
                "$unwind": {
                    "path": "$tracks.creator",
                    "preserveNullAndEmptyArrays": true
                }
            },
            {
                "$addFields": {
                    "tracks.creator.userid": {
                        "$toString": "$tracks.creator._id"
                    }
                }
            },
            {
                "$group": {
                    "_id": "$_id",
                    "songId": { "$first": "$songId" },
                    "title": { "$first": "$title" },
                    "createdBy": { "$first": "$createdBy" },
                    "creator": { "$first": "$creator" },
                    "bpm": {"$first": "$bpm" },
                    "timeSignature": {"$first": "$timeSignature" },
                    "forkedFrom": {"$first": "$forkedFrom" },
                    "impressions": {"$first": "$impressions" },
                    "tracks": { "$push": "$tracks" }
                }
            }
        ]).toArray();

        song = songArray[0] || null;

        // console.log(song);
        console.dir(song, {"depth": null});

    }

    return res.render("song", {
        "csrfToken": req.csrfToken(),
        "username": req.session.username,
        "userid": req.session.userid,
        "song": song
    });
});


router.post("/savesong", async (req, res) => {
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

    console.log(songInfo.songId);
    const songId = songInfo.songId || crypto.randomUUID(); // Generate a 64-char token
    console.log(songId);
    songInfo.songId = songId;

    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);
    const saveResult = await dbInstance.collection("songs").replaceOne(
        {
            "songId": songId
        },
        songInfo,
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


router.delete("/deletesong", async (req, res) => {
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
    return res.status(200).send({
        "result": "success",
        "deletedTracks": tracksToDelete,
        "deletedSongId": songId
    });

});


router.get("/profile", async (req, res) => {

    if (!req.session.username) {
        return res.redirect("/");
    }
    const { userId } = req.query;
    console.log("requested user id", userId);

    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);

    const user = await dbInstance.collection("users").findOne(
        {
            "_id": toId(userId)
        },
        {
            "projection": {
                "password": 0
            }
        }
    );

    user.joined = user.joined.toISOString().slice(0, 10);
    user.userId = user._id.toString();

    const mySongs = await dbInstance.collection("songs").find(
        {
            "$or": [
                {
                    "createdBy": toId(userId)
                },
                {
                    "tracks.createdBy": toId(userId)
                }
            ]
        },
        {
            "projection": {
                "_id": 0,
                "title": 1,
                "songId": 1,
                "createdBy": 1
            }
        }
    ).toArray();

    for (const song of mySongs) {
        song.created = song.createdBy.equals(user._id);
    }

    console.log(mySongs);
    console.log(user);

    res.render("profile", {
        "csrfToken": req.csrfToken(),
        "username": req.session.username,
        "userid": req.session.userid,
        "user": user,
        "songs": mySongs
    });
});


router.post("/updateprofile", async (req, res) => {

    const { userId, about } = req.body;

    if (userId !== req.session.userid) {
        return res.status(404).json({"error": "unauthorized user"});
    }

    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);
    const updateResult = await dbInstance.collection("users").updateOne(
        {
            "_id": toId(userId)
        },
        {
            "$set": {
                "about": about
            }
        }
    );

    return res.status(200).json({
        "message": "success",
        "aboutMe": about,
        "userId": userId,
        "updateResult": updateResult
    });
});


export default router;
