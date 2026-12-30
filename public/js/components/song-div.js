import {
    mixTracks,
    encodeBufferToBlob,
    midifyChords,
    deleteAudioFromS3,
} from "../utils.js";
import { Poller } from "../poller.js";

// import Tone.js library
import * as Tone from "https://esm.sh/tone@15.5.54";

const userid = document.querySelector('meta[name="userid"]').content;

class Song extends HTMLElement {

    #observer = null;

    connectedCallback() {
        this.render();
        this.attachListeners();
        this.globalTime = 0;
        this.leftTimelineMargin = 0;
        this.chatUsers = [];
        this.chatChats = [];

        const songId = this.getAttribute("song-id") || "";

        this._poller = new Poller({
            "url": `/api/get/chat?songId=${songId}`,
            "interval": 30000,
            "onNew": (data) => {
                const chatButtonChatCount = this.querySelector(".chat-button-chat-count");
                if (songId && data.chats && data.chats.length > 0) {
                    this.chatChats = data.chats;
                    this.chatUsers = data.chatUsers;
                    // update chat button counter
                    chatButtonChatCount.textContent = this.chatChats.length;
                }
                // console.log(new Date());
                // console.log(data);
            }
        });
        this._poller.start();

        this.transport = Tone.getTransport();
    }

    disconnectedCallback() {
        this.#observer.disconnect();
        this._poller?.stop();
    }

    get tracks() {
        return this.querySelectorAll("song-track, new-track");
    }

    get dirty() {
        return [...this.tracks].some(track => track.metadataModified || track.trackModified || track.markedForDeletion);
    }

    get widestTrackWidth() {
        // get the full width of the widest track
        return Array.from(this.tracks).reduce((maxWidth, track) => {
            return Math.max(maxWidth,
                parseFloat(track.style.left) + parseFloat(getComputedStyle(track).width));
        }, 0);
    }

    #formatTime(iso) {
        if (!iso) return "";
        const d = new Date(iso);
        const date = d.toLocaleDateString("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
        const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        return `${date} ${time}`;
    }

    renderChats() {
        const chatHistory = this.querySelector(".chat-history");
        // console.log("YOU DOG YOU!!!!", this.chatChats);
        chatHistory.innerHTML = this.chatChats.map((chat) => {
            const userAvatar = this.chatUsers[chat.createdBy].avatar || "tenor.png";
            return (`<div class="song-chat-chat">
                    <input type="hidden" class="chat-created-by" value="${chat.createdBy}">
                    <div class="chat-created-by-name">
                        <img width="20" src="/images/avatars/${userAvatar}">
                        ${this.chatUsers[chat.createdBy].username}
                    </div>
                    <div class="chat-text">
                        <div class="chat-post-time">
                            ${this.#formatTime(chat.postTime)}
                        </div>
                        <div class="chat-text-text">
                            <span>${chat.text}</span>
                        </div>
                    </div>
                </div>`);
        }).join("");

        // scroll the chat history to the bottom
        chatHistory.scrollTo({
            "top": chatHistory.scrollHeight,
            "behavior": "smooth"
        });
    }

    async postChat(text, postTime) {
        const csrfToken = document.querySelector('meta[name="csrf-token"]').content;
        const username = document.querySelector('meta[name="username"]').content;
        const useravatar = document.querySelector('meta[name="useravatar"]').content;
        const songId = this.getAttribute("song-id") || "";

        const pushChatLocally = () => {
            this.chatUsers[userid] = {
                "username": username,
                "avatar": useravatar
            };
            this.chatChats.push(
                {
                    "createdBy": userid,
                    "text": text,
                    "postTime": postTime
                }
            );
        }

        if (songId) {
            // post fetch request
            const postResult = await fetch("/api/post/chat", {
                "method": "POST",
                "credentials": "same-origin",
                "headers": {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrfToken,
                },
                "body": JSON.stringify({
                    "songId": songId,
                    "userid": userid,
                    "text": text,
                    "postTime": postTime
                }),
            });

            // TODO: if post successful, update chatChats bzw. chatUsers and renderChats immediately
            if (postResult.ok) pushChatLocally();

        } else {
            console.log("new song ... chats local ...");
            pushChatLocally();
        }

        this.renderChats();
    }

    render() {
        // set DOM element values based on attributes passed to <song-div>
        const songTitleInput = this.querySelector(".song-title-input");
        songTitleInput.value = this.getAttribute("song-title");
        document.title = "Sing with me! \u2013 " + songTitleInput.value;
        const createdByInput = this.querySelector(".created-by-input");
        createdByInput.value = this.getAttribute("created-by-name");
        const bpmInput = this.querySelector(".bpm-input");
        bpmInput.value = this.getAttribute("bpm");
        const timeSignatureSelect = this.querySelector(".time-signature-select");
        timeSignatureSelect.value = this.getAttribute("time-signature");
    }

    attachListeners() {
        const username = document.querySelector('meta[name="username"]').content;

        this.addEventListener("click", async (e) => {
            if (e.target.closest(".play-all-button")) {
                e.preventDefault();
                this.tracks.forEach(songTrack => {
                    songTrack.setSelection(true);
                });
                // TODO: have to schedule transport to stop when total time is reached
                // start the master transport and the tracks will play
                this.transport.start("+0.1");
                // this.tracks.forEach(songTrack => {
                //     songTrack.playTrack(songTrack.volumeFactor, true);
                // });
            } else if (e.target.closest(".stop-all-button")) {
                e.preventDefault();
                this.transport.stop();
                // this.tracks.forEach(songTrack => {
                //     songTrack.stopTrack();
                // });
            } else if (e.target.closest(".pause-all-button")) {
                e.preventDefault();
                this.transport.pause();
                // this.tracks.forEach(songTrack => {
                //     songTrack.pauseTrack();
                // });
            } else if (e.target.closest(".mute-all-button")) {
                const muteAllButton = this.querySelector(".mute-all-button");
                if (muteAllButton.textContent === "Mute all") {
                    muteAllButton.textContent = "Unmute all";
                    for (const track of this.tracks) {
                        track.setMuted(true);
                    }
                } else {
                    muteAllButton.textContent = "Mute all";
                    for (const track of this.tracks) {
                        track.setMuted(false);
                    }
                }
            } else if (e.target.closest(".add-new-track-button")) {
                e.preventDefault();
                const addNewTrackDiv = this.querySelector(".add-new-track-div");
                const timeStamp = `${Date.now()}`;
                // create new track (NewTrack object) and add it to the DOM
                const el = document.createElement("new-track");
                el.setAttribute("trackId", timeStamp);
                el.setAttribute("filename", `${userid}-${timeStamp}.webm`);
                el.setAttribute("title", "New track");
                el.setAttribute("description", "");
                el.setAttribute("created-by", userid);
                el.setAttribute("created-by-name", username);
                el.setAttribute("saved", "false");
                // add this track to the DOM
                addNewTrackDiv.prepend(el); // your track container
            } else if (e.target.closest(".add-chords-track-button")) {
                e.preventDefault();
                const chordsBlob = await midifyChords(null, "guitar_acoustic");

                const addNewTrackDiv = this.querySelector(".add-new-track-div");
                const timeStamp = `${Date.now()}`;
                // create new song track (SongTrack object) and add it to the DOM
                const el = document.createElement("song-track");
                el.setAttribute("trackId", timeStamp);
                el.setAttribute("filename", `${userid}-chords-${timeStamp}.webm`);
                el.blob = chordsBlob;
                el.setAttribute("title", "New chords track");
                el.setAttribute("description", "");
                el.setAttribute("created-by", userid);
                el.setAttribute("created-by-name", username);
                el.setAttribute("saved", "false");
                // add this track to the DOM
                addNewTrackDiv.prepend(el); // your track container

            } else if (e.target.closest(".save-song-button")) {
                e.preventDefault();

                // save any modified tracks to S3
                for (const track of this.tracks) {
                    if (track.trackModified) {
                        await track.saveTrack();
                    }
                    if (track.markedForDeletion) {
                        // delete any tracks marked for deletion from S3
                        await deleteAudioFromS3(track.getAttribute("filename"));
                        // remove the track after deleting audio
                        track.remove();
                    }
                }

                const songInfo = this.getSongData();
                console.log(songInfo);
                songInfo.modified = new Date();

                if (!songInfo.title) {
                    songInfo.title = `a new song by ${username}`;
                    // update the input accordingly
                    const songTitleInput = this.querySelector(".song-title-input");
                    songTitleInput.value = songInfo.title;
                }
                console.log(songInfo);

                const requestBody = {"songInfo": songInfo};

                const csrfToken = document.querySelector('meta[name="csrf-token"]').content;

                const postResult = await fetch("/api/save/song", {
                    "method": "POST",
                    "credentials": "same-origin",
                    "headers": {
                        "Content-Type": "application/json",
                        "X-CSRF-Token": csrfToken,
                    },
                    "body": JSON.stringify(requestBody),
                });
                const data = await postResult.json();

                if (postResult.ok) {
                    this.tracks.forEach(track => {
                        track.setTrackModified(false);
                        track.setMetadataModified(false);
                    });
                }

                console.log(data);
                // set song id value
                if (data.songId) {
                    this.setAttribute("song-id", data.songId);
                    console.log("updated song id", data.songId);

                    // update the url to include song-id
                    const url = new URL(window.location.href);
                    url.searchParams.set("songId", data.songId);
                    window.history.replaceState(null, "", url);
                }

            } else if (e.target.closest(".download-song-button")) {

                const songTracksToMix = Array.from(this.tracks).filter(songTrack => !songTrack.isMuted());
                const mixedBuffer = await mixTracks(songTracksToMix);
                const mixedBlob = await encodeBufferToBlob(mixedBuffer, "mp3");
                const mixedUrl = URL.createObjectURL(mixedBlob);

                // create a link in memory to hold the url
                const a = document.createElement("a");
                a.href = mixedUrl;
                const songTitle = this.querySelector(".song-title-input").value.replace(/ /g, "_");;

                a.download = `SWM_${songTitle}.mp3`; // filename
                a.click();

            } else if (e.target.closest(".timeline")) {
                e.preventDefault();
                // cue all tracks to click position
                const timeLine = this.querySelector(".timeline");
                const rect = timeLine.getBoundingClientRect();
                const globalTime = (e.clientX - rect.left - this.leftTimelineMargin) / this.timeFactor;

                // console.log("global time: " + globalTime, "clientX: " + e.clientX + "px", "left margin: " + this.leftTimelineMargin + "px", this.timeFactor + "px / s");
                for (const track of this.tracks) {
                    track.seek(globalTime);
                }
                this.syncTimeline(globalTime, true);
            } else if (e.target.closest(".chat-button")) {
                e.preventDefault();
                const chatOverlay = this.querySelector(".chat-overlay");
                // refresh chats
                this._poller.refresh();
                chatOverlay.showModal();
                this.renderChats();
            } else if (e.target.closest(".chat-submit-button")) {
                const chatTextarea = this.querySelector(".chat-textarea");
                const chatSubmitButton = this.querySelector(".chat-submit-button");
                const chatText = chatTextarea.value;
                const postTime = new Date();
                await this.postChat(chatText, postTime);
                chatSubmitButton.disabled = true;
                chatTextarea.value = "";
            } else if (e.target.closest(".close-chat-overlay")) {
                e.preventDefault();
                const chatOverlay = this.querySelector(".chat-overlay");
                chatOverlay.close();
            }
        });

        this.addEventListener("input", (e) => {
            if (e.target.closest(".chat-textarea")) {
                const chatTextarea = this.querySelector(".chat-textarea");
                const chatSubmitButton = this.querySelector(".chat-submit-button");
                if (chatTextarea.value.length > 0) chatSubmitButton.disabled = false;
            } else if (e.target.closest(".song-title-input")) {
                const songTitleInput = this.querySelector(".song-title-input");
                document.title = "Sing with me! \u2013 " + songTitleInput.value;
            }
        });
    }

    getSongData(onlySaved) {
        const songTrackInfo = Array.from(this.tracks)
            .map(track => track.getTrackData())
            .filter(trackData => {
                return (!onlySaved || trackData.saved === "true")
            });

        return {
            "songId": this.getAttribute("song-id"),
            "title": this.querySelector(".song-title-input").value,
            "bpm": this.querySelector(".bpm-input").value,
            "timeSignature": this.querySelector(".time-signature-select").value,
            "createdBy": this.getAttribute("created-by"),
            "forkedFrom": "",
            "impressions": 0,
            "tracks": songTrackInfo,
            "chats": this.chatChats
        };
    }

    updateTimeline() {
        const tracks = this.tracks;
        const timeLine = this.querySelector(".timeline");
        if (tracks.length < 1) {
            timeLine.classList.add("hidden-div");
            return;
        }

        timeLine.classList.remove("hidden-div");
        this.timeFactor = tracks[0].getTimeFactor();
        this.leftTimelineMargin = parseFloat(getComputedStyle(tracks[0]).marginLeft);
        // console.log(`time factor: ${this.timeFactor} pixels per second`);

        const tickInterval = 10;
        const timelineItems = this.querySelector(".timeline-items");
        const totalDuration = Array.from(tracks).reduce((max, track0) => {
            return Math.max(max, parseFloat(track0.duration));
        }, 0);
        const nItems = Math.floor(totalDuration / tickInterval) + 1;
        // console.log("total duration: ", totalDuration, "nItems: ", nItems);
        timelineItems.innerHTML = `
            <div style="display: inline-block; width: 10px;">
            </div>
        `;
        for (let item = 0; item < nItems; item++) {
            const width = (item === nItems - 1) ? "60px" : `${tickInterval * this.timeFactor}px`;
            const timeString = (item === 0) ? "0" : `${item * tickInterval} s`;
            // console.log(width);
            timelineItems.innerHTML += `
                <div class="timeline-item" style="width: ${width};">
                    <span class="timeline-content">&nbsp;${timeString}</span>
                </div>
            `
        }
        this.closest("body").style.width = this.widestTrackWidth + 50 + "px";
        // console.log(timelineItems);
        // set the timeline width to match the containing "whole-song-div"
        const wholeSongDiv = document.getElementById("whole-song-div");
        timeLine.style.width = wholeSongDiv.scrollWidth + "px";
    }

    syncTimeline(t, force) {
        // update the timeline
        // force used to set timeline position no matter what (like on a click event)
        // TODO: this logic isn't robust if the "leading" track ends before the others, the timeline stops syncing
        if (this.timeFactor && (t < 0.1 || t > this.globalTime) || force) {
            // console.log(t);
            const timelineTimer = this.querySelector(".timeline-timer");
            timelineTimer.style.width = (this.leftTimelineMargin + this.timeFactor * t) + "px";
            this.globalTime = t;
        }
    }

}

customElements.define("song-div", Song);
