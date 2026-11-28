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
    const songList = await dbInstance.collection("songs").find(
        {
        },
        {
            "_id": 1,
            "songId": 1,
            "title": 1,
            "createdBy": 1,
            "dateCreated": 1
        }
    ).toArray();

    console.log(songList);

    // don't cache song list so that back-button will get up-to-date list every time
    res.set("Cache-Control", "no-store");

    return res.render("songlist", {
        "csrfToken": req.csrfToken(),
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
    let song0;

    if (!songId) {
        song = {
            "songId": "",
            "title": "",
            "tracks": [],
            "bpm": 100,
            "timeSignature": 4,
            "createdBy": req.session.username,
            "date": new Date()
        }
    } else {
        // fetch the song metadata from Mongo and load the song page
        const { dbInstance } = await connectToDatabase(process.env.DB_NAME);
        song = await dbInstance.collection("songs").findOne({"songId": songId});
        console.log(song);

        song0 = {
            "songId": songId,
            "title": "By the Time I Get to Phoenix",
            "bpm": 100,
            "timeSignature": 4,
            "tracks": [
                {
                    "id": 1,
                    "title": "track 1",
                    "description": "",
                    "createdBy": "Mark",
                    "filename": "recording-1787261502629.webm"
                },
                {
                    "id": 2,
                    "title": "track 2",
                    "description": "",
                    "createdBy": "Mathieu",
                    "filename": "recording-1787261502629.webm"
                }
            ],
            "createdBy": "Mark"
        }
    }

    return res.render("song", {
        "csrfToken": req.csrfToken(),
        "username": req.session.username,
        "song": song
    });
});


router.post("/savesong", async (req, res) => {
    if (!req.session.username) {
        return res.json({"result": "you're not logged in even!!"});
    }

    const { songInfo } = req.body;
    console.log(songInfo);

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


export default router;
