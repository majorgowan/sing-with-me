import express from "express";
import { analyze } from "../utils/cerebras.js";
import { parseFromLLM } from "json-llm-repair";
import { connectToDatabase, toId } from "../utils/db.js";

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


router.get("/update/songlist", async (req, res) => {

    const { dbInstance } = await connectToDatabase(process.env.DB_NAME);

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

    // don't cache song list so that back-button will get up-to-date list every time
    res.set("Cache-Control", "no-store");

    return res.json( {
        "songList": songList
    });

});


export default router;
