import express from "express";
import { connectToDatabase, toId } from "../utils/db.js";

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

    // dbInstance for retrieving song info bzw. user info
    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);

    const user = await dbInstance.collection("users").findOne(
        {
            "_id": toId(req.session.userid)
        },
        {
            "projection": {
                "password": 0
            }
        }
    );

    return res.render("songlist", {
        "csrfToken": req.csrfToken(),
        "userid": req.session.userid,
        "user": user
    });
});


router.get("/song", async (req, res) => {
    if (!req.session.username) {
        return res.redirect("/");
    }
    const { songId } = req.query;
    console.log("requested song id", songId);

    let song;
    let songUsersArray;

    // dbInstance for retrieving song info bzw. user info
    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);

    // fetch logged-in user info
    const user = await dbInstance.collection("users").findOne(
        {
            "_id": toId(req.session.userid)
        },
        {
            "projection": {
                "password": 0
            }
        }
    );

    if (!songId) {
        song = {
            "songId": "",
            "title": `A song by ${req.session.username}`,
            "tracks": [],
            "bpm": 100,
            "timeSignature": 4,
            "createdBy": toId(req.session.userid),
            "date": new Date()
        }

        // add user to songUsers
        songUsersArray = await dbInstance.collection("users").find(
            {
                "_id": toId(req.session.userid)
            },
            {
                "projection": {
                    "password": 0
                }
            }
        ).toArray();

    } else {
        // fetch the song metadata from Mongo and load the song page
        song = await dbInstance.collection("songs").findOne(
            {
                "songId": songId
            }
        );

        // cast createdBy to string for client side sanity
        song.createdBy = song.createdBy.toString();
        console.log(song.createdBy);

        console.log(song.chats);

        // build list of distinct users in chats and tracks (as mongo ObjectIds for query sanity)
        const songUsersList = [...new Set([
            song.createdBy,
            ...(song.tracks?.map(t => t.createdBy.toString()) ?? []),
            ...(song.chats?.map(c => c.createdBy.toString()) ?? [])
        ].filter(Boolean))].map(id => toId(id));

        console.log(songUsersList);

        // get object mapping userIds to user info
        songUsersArray = await dbInstance.collection("users").find(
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

    }

    const songUsers = Object.fromEntries(
        songUsersArray.map(({ _id, ...rest }) => [_id.toString(), rest])
    );
    console.log(songUsers);

    return res.render("song", {
        "csrfToken": req.csrfToken(),
        "user": user,
        "userid": req.session.userid,
        "song": song,
        "songUsers": songUsers
    });
});


router.get("/profile", async (req, res) => {

    if (!req.session.username) {
        return res.redirect("/");
    }
    const { userid } = req.query;
    console.log("requested user id", userid);

    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);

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

    user.joined = user.joined.toISOString().slice(0, 10);
    user.userid = user._id.toString();

    const mySongs = await dbInstance.collection("songs").find(
        {
            "$or": [
                {
                    "createdBy": toId(userid)
                },
                {
                    "tracks.createdBy": toId(userid)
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



export default router;
