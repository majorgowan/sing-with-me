import {
    mixTracks,
    encodeBufferToBlob,
    midifyChords,
    deleteAudioFromS3,
} from "../utils.js";
import { Poller } from "../poller.js";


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
            "url": `/api/update/chat?songId=${songId}`,
            "interval": 30000,
            "onNew": (data) => {
                if (data.chats && data.chats.length > 0) {
                    this.chatChats = data.chats;
                    this.chatUsers = data.chatUsers;
                }
                console.log(new Date());
                console.log(data);
            }
        });
        this._poller.start();
    }

    disconnectedCallback() {
        this.#observer.disconnect();
        this._poller?.stop();
    }

    get tracks() {
        return this.querySelectorAll("song-track, new-track");
    }

    get chats() {
        return this.querySelectorAll(".song-chat-chat");
    }

    get widestTrackWidth() {
        // get the full width of the widest track
        return Array.from(this.tracks).reduce((maxWidth, track) => {
            return Math.max(maxWidth,
                parseFloat(track.style.left) + parseFloat(getComputedStyle(track).width));
        }, 0);
    }

    createChat(createdBy, createdByName, text) {
        const el = document.createElement("div");
        el.classList.add("song-chat-chat");
        el.innerHTML = `
            <input type="hidden" class="chat-created-by" value=${createdBy}>
            <div class="chat-created-by-name">${createdByName}</div>
            <div class="chat-text">${text}</div>
        `;
        return el;
    }

    renderChats() {
        const chatHistory = this.querySelector(".chat-history");
        chatHistory.innerHTML = this.chatChats.map((chat) =>
            `<div class="song-chat-chat">
                <input type="hidden" class="chat-created-by" value="${chat.createdBy}">
                <div class="chat-created-by-name">${this.chatUsers[chat.createdBy].username}</div>
                <div class="chat-text">${chat.text}</div>
            </div>`
        ).join("");
    }

    async postChat(text) {
        // TODO: push chat to server on submit button
        //       and then renderChats instead of creating new element in place
        const csrfToken = document.querySelector('meta[name="csrf-token"]').content;
        const userId = document.querySelector('meta[name="userid"]').content;
        const songId = this.getAttribute("song-id") || "";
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
                    "userId": userId,
                    "text": text
                }),
            });
            console.log(await postResult);

            // TODO: if post successful, update chatChats bzw. chatUsers and renderChats immediately
        }
    }

    render() {
        // set DOM element values based on attributes passed to <song-div>
        const songTitleInput = this.querySelector(".song-title-input");
        songTitleInput.value = this.getAttribute("song-title");
        const createdByInput = this.querySelector(".created-by-input");
        createdByInput.value = this.getAttribute("created-by-name");
        const bpmInput = this.querySelector(".bpm-input");
        bpmInput.value = this.getAttribute("bpm");
        const timeSignatureSelect = this.querySelector(".time-signature-select");
        timeSignatureSelect.value = this.getAttribute("time-signature");
    }

    attachListeners() {
        this.addEventListener("click", async (e) => {
            if (e.target.closest(".play-all-button")) {
                e.preventDefault();
                this.tracks.forEach(songTrack => {
                    songTrack.setSelection(true);
                });
                this.tracks.forEach(songTrack => {
                    songTrack.playTrack(songTrack.volumeFactor, true);
                });
            } else if (e.target.closest(".stop-all-button")) {
                e.preventDefault();
                this.tracks.forEach(songTrack => {
                    songTrack.stopTrack();
                });
            } else if (e.target.closest(".pause-all-button")) {
                e.preventDefault();
                this.tracks.forEach(songTrack => {
                    songTrack.pauseTrack();
                });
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
                console.log(e.target.dataset.username);
                const userName = e.target.dataset.username;
                const userId = e.target.dataset.userid;
                const addNewTrackDiv = this.querySelector(".add-new-track-div");
                const timeStamp = `${Date.now()}`;
                // create new track (NewTrack object) and add it to the DOM
                const el = document.createElement("new-track");
                el.setAttribute("trackId", timeStamp);
                el.setAttribute("filename", `${userId}-${timeStamp}.webm`);
                el.setAttribute("title", "New track");
                el.setAttribute("description", "");
                el.setAttribute("created-by", userId);
                el.setAttribute("created-by-name", userName);
                el.setAttribute("saved", "false");
                // add this track to the DOM
                addNewTrackDiv.prepend(el); // your track container
            } else if (e.target.closest(".add-chords-track-button")) {
                e.preventDefault();
                console.log(e.target.dataset.username);

                const chordsBlobUrl = await midifyChords(null, "guitar_acoustic");

                const userName = e.target.dataset.username;
                const userId = e.target.dataset.userid;
                const addNewTrackDiv = this.querySelector(".add-new-track-div");
                const timeStamp = `${Date.now()}`;
                // create new song track (SongTrack object) and add it to the DOM
                const el = document.createElement("song-track");
                el.setAttribute("trackId", timeStamp);
                el.setAttribute("filename", `${userId}-chords-${timeStamp}.webm`);
                el.setAttribute("blobUrl", chordsBlobUrl);
                el.setAttribute("title", "New chords track");
                el.setAttribute("description", "");
                el.setAttribute("created-by", userId);
                el.setAttribute("created-by-name", userName);
                el.setAttribute("saved", "false");
                // add this track to the DOM
                addNewTrackDiv.prepend(el); // your track container

            } else if (e.target.closest(".save-song-button")) {
                e.preventDefault();

                // save any modified tracks to S3
                for (const track of this.tracks) {
                    if (track.modified) {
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
                    const userName = document.querySelector(".add-new-track-button").dataset.username;
                    songInfo.title = `a new song by ${userName}`;
                    // update the input accordingly
                    const songTitleInput = this.querySelector(".song-title-input");
                    songTitleInput.value = songInfo.title;
                }
                console.log(songInfo);

                const requestBody = {"songInfo": songInfo};

                const csrfToken = document.querySelector('meta[name="csrf-token"]').content;

                const postResult = await fetch("/savesong", {
                    "method": "POST",
                    "credentials": "same-origin",
                    "headers": {
                        "Content-Type": "application/json",
                        "X-CSRF-Token": csrfToken,
                    },
                    "body": JSON.stringify(requestBody),
                });
                const data = await postResult.json();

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
                const mixedUrl = await encodeBufferToBlob(mixedBuffer, "mp3");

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
                this.renderChats();
                const chatOverlay = this.querySelector(".chat-overlay");
                chatOverlay.classList.remove("hidden-div");
                // TODO: add getter method to discover existing chats
                //       and then method to add chat dynamically
                //       gather chats in getSongInfo()
                // TODO: better idea is to have a users array for the song so
                //       we don't have to keep copying the users into track and chat info
                //       will require some refactoring on the server side
            } else if (e.target.closest(".chat-submit-button")) {
                const chatHistory = this.querySelector(".chat-history");
                const chatTextarea = this.querySelector(".chat-textarea");
                const chatSubmitButton = this.querySelector(".chat-submit-button");
                const createdBy = chatSubmitButton.dataset.userid;
                const createdByUser = chatSubmitButton.dataset.username;
                const chatText = chatTextarea.value;

                await this.postChat(chatText);

                // const newChat = this.createChat(createdBy, createdByUser, chatText);
                // chatHistory.appendChild(newChat);
                // // scroll the chat history to the bottom
                // chatHistory.scrollTo({
                //     "top": chatHistory.scrollHeight,
                //     "behavior": "smooth"
                // });
                // clear the textarea and disable the submit button
                chatSubmitButton.disabled = true;
                chatTextarea.value = "";
                // TODO: use fetch API to update chat (rather than requiring a SaveSong)

            } else if (e.target.closest(".close-chat-overlay")) {
                e.preventDefault();
                const chatOverlay = this.querySelector(".chat-overlay");
                chatOverlay.classList.add("hidden-div");
            }
        });

        this.addEventListener("input", (e) => {
            if (e.target.closest(".chat-textarea")) {
                const chatTextarea = this.querySelector(".chat-textarea");
                const chatSubmitButton = this.querySelector(".chat-submit-button");
                if (chatTextarea.value.length > 0) chatSubmitButton.disabled = false;
            }

        });
    }

    getSongData(onlySaved) {
        const songTrackInfo = Array.from(this.tracks)
            .map(track => track.getTrackData())
            .filter(trackData => {
                return (!onlySaved || trackData.saved === "true")
            });

        // get chats
        const songChats = Array.from(this.chats)
            .map(chat => (
                {
                    "createdBy": chat.querySelector(".chat-created-by").value,
                    "text": chat.querySelector(".chat-text").textContent
                }
            ));

        return {
            "songId": this.getAttribute("song-id"),
            "title": this.querySelector(".song-title-input").value,
            "bpm": this.querySelector(".bpm-input").value,
            "timeSignature": this.querySelector(".time-signature-select").value,
            "createdBy": this.getAttribute("created-by"),
            "forkedFrom": "",
            "impressions": 0,
            "tracks": songTrackInfo,
            "chats": songChats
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
