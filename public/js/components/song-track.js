import {
    loadAudioBlob,
    uploadAudioToS3,
    makeWaveSurfer,
    makeRecorder,
    createDrumLoop,
    editTrack,
    midifyTrack,
    aiTrack,
    encodeBlobToWebm,
    appendToFilename,
    computeAmplitudeEnvelope,
    drawEnvelope
} from "../utils.js";

import {
    analyzeRhythm,
    analyzeKey,
    analyzeMelody
} from "../worker-manager.js";

import {
    animateScroll
} from "../global-utils.js";

const userid = document.querySelector('meta[name="userid"]').content;

class SongTrack extends HTMLElement {
    // can omit constructor if not using Shadow DOM
    // constructor() {
    //    super();
    //}

    connectedCallback() {
        this.render();
        const blobUrl = this.getAttribute("blobUrl");
        this.initWaveform(blobUrl);
        this.attachListeners();
        this.selectStartPct = null;
        this.selectEndPct = null;
        this.midiData = this.hasAttribute("midiData")
            ? JSON.parse(this.getAttribute("midiData"))
            : undefined;
    }

    disconnectedCallback() {
        clearInterval(this._countDown);
        clearTimeout(this._confirmTimeout);
    }

    hide() {
        this.querySelector(".track-div").classList.add("hidden-track");
    }

    render() {
        const trackId = this.getAttribute("trackId");
        const filename = this.getAttribute("filename");
        const title = this.getAttribute("title");
        const createdBy = this.getAttribute("created-by");
        const createdByName = this.getAttribute("created-by-name");
        // get the username of the logged in user (certain features only if track owned by that user)
        const isOwner = userid === createdBy;
        const volume = this.getAttribute("volume") || 1;

        this.innerHTML = `
            <div class="track-div" data-track-id="${trackId}">
                <div class="waveform-wrapper">
                    <div class="waveform-track" data-filename="${filename}"></div>
                    <div class="waveform-range-select hidden-div"></div>
                </div>
                <div class="track-edit-div hidden-div">
                    <div class="track-edit-range-div hidden-div">
                        <div class="select-time-range">
                            <input type="text" inputmode="decimal" pattern="\\d*\\.?\\d*"
                                   maxlength="6" class="select-time-input select-time-start">
                            &ndash;
                            <input type="text" inputmode="decimal" pattern="\\d*\\.?\\d*" 
                                   maxlength="6" class="select-time-input select-time-end">
                            s
                        </div>
                    </div>
                    <div class="track-edit-number-div hidden-div">
                        <div class="select-number">
                            <input type="text" inputmode="decimal" pattern="-?\\d*\\.?\\d*"
                                   value="  0" maxlength="6" class="select-time-input shift-time">
                            s
                        </div>
                        <button class="swm-button swm-mini-button apply-shift-button">Apply</button>
                    </div>
                    <div class="track-edit-buttons">
                        <button class="swm-button swm-mini-button clear-button">Clear</button>
                        <button class="swm-button swm-mini-button copy-button">Copy</button>
                        <button class="swm-button swm-mini-button loop-button">Loop</button>
                        <button class="swm-button swm-mini-button shift-button">Shift</button>
                    </div>
                </div>
                <div class="track-detail">
                    <button class="move-grab-button">&parallel;</button>
                    <input type="range" min="0" max="1" step="0.1" value="${volume}" class="swm-slider track-volume-slider">
                    <div class="track-detail-head-div">
                        <div>
                            <div>
                                <input class="title-input description-button" type="text" value="${title}" readonly tabindex="-1" title="">
                            </div>
                            <div>
                                By: ${createdByName}
                            </div>
                        </div>
                        <div class="modified-div hidden-div">
                        MODIFIED
                        </div>
                    </div>
                    <div class="dots-menu-wrap">
                        <button class="swm-button dots-button">&#x22EE;</button>
                        <div class="dots-menu">
                            <button class="duplicate-button">Duplicate</button>
                            <!-- TODO: implement description popover, editable if owner -->
                            <button class="description-button">Description</button>
                            <button class="delete-track-button ${!isOwner ? 'hidden-menu-button' : ''}">Delete</button>
                            <button class="confirm-delete-track-button hidden-menu-button">Confirm</button>
                            <button class="show-envelope-button">Show envelope</button>
                        </div> 
                    </div>
                    <label class="swm-checkbox mute-checkbox-label hidden-label">
                        <input type="checkbox" class="mute-checkbox">
                        Mute
                    </label>
                    <div class="track-buttons-div">
                        <!-- only for recording -->
                        <div class="track-record-buttons hidden-div">
                            <button class="swm-vcr-button record-button" title="Record"><svg width="20" height="20"><use href="#i-record"/></svg></button>
                        </div>
                        <div class="track-detail-buttons hidden-div">
                            <button class="swm-vcr-button play-track-button" title="Play track"><svg width="20" height="20"><use href="#i-play"/></svg></button>
                            <button class="swm-vcr-button stop-track-button" title="Stop track"><svg width="20" height="20"><use href="#i-stop"/></svg></button>
                            <button class="swm-button midify-track-button" type="button">Midify</button>
                            <div class="hidden-div instrument-popover popover">
                                <button class="popover-item" data-instrument="piano">🎹 Piano</button>
                                <button class="popover-item" data-instrument="violin">🎻 Violin</button>
                                <button class="popover-item" data-instrument="cello">🎻 Cello</button>
                                <button class="popover-item" data-instrument="guitar_acoustic">🎸 Acoustic Guitar</button>
                                <button class="popover-item" data-instrument="flute">🪈 Flute</button>
                                <button class="popover-item" data-instrument="saxophone">🎷 Sax</button>
                                <button class="popover-item" data-instrument="guitar_nylon">🎸 Nylon Guitar</button>
                                <button class="popover-item" data-instrument="synth">🎹 Synth</button>
                            </div>
                            <button class="swm-button ai-track-button" type="button">AI</button>
                            <div class="spinner-div ai-spinner-div hidden-div"></div>
                        </div>
                    </div>
                    <div class="input-overlay hidden-div">
                        <textarea class="input-overlay-input" rows="4" placeholder="instructions for AI composer"></textarea>
                        <div class="input-overlay-buttons-div">
                            <button class="swm-button ai-submit-button">Submit</button>
                            <button class="swm-button ai-cancel-button">Cancel</button>
                        </div>
                    </div>
                </div>
            </div>
        `
    }

    async initWaveform(url) {
        if (url) {
            // e.g. if copied from another track
            this.blobUrl = url;
            this.recordedBlob = await fetch(url).then(r => r.blob());
            // the copy is by-definition modified
            this.setModified();
        } else {
            const filename = this.getAttribute("filename");
            if (!filename) return;
            this.recordedBlob = await loadAudioBlob(filename);
            this.blobUrl = URL.createObjectURL(this.recordedBlob);
            // loaded from disk, so initially not modified
            this.setModified(true);
        }
        this.wavesurfer = makeWaveSurfer(this, this.blobUrl);
    }

    getTrackData() {
        return {
            "trackId": this.getAttribute("trackId"),
            "filename": this.getAttribute("filename"),
            "title": this.getAttribute("title"),
            "description": this.getAttribute("description"),
            "saved": this.getAttribute("saved"),
            "duration": this.duration,
            "createdBy": this.getAttribute("created-by"),
            "midiData": this.midiData,
            "volume": this.volumeFactor
        };
    }

    setReadOnly(dontDoIt) {
        // saved track can't be edited
        return dontDoIt ? "" : "readonly";
    }

    hasAudio() {
        if (this.wavesurfer) {
            return this.wavesurfer.getSrc().startsWith("blob:");
        }
        return false;
    }

    get volumeFactor() {
        const volumeSlider = this.querySelector(".track-volume-slider");
        return parseFloat(volumeSlider.value);
    }

    seek(time) {
        this.wavesurfer.setTime(time);
    }

    setDuration(duration) {
        this.duration = duration;
        this.querySelector(".waveform-track").style.width = (40 * duration) + "px";
    }

    getTimeFactor() {
        if (!this.hasAudio()) return null;
        // pixels per second
        return parseFloat(this.querySelector(".waveform-track").style.width) / this.duration;
    }

    setModified(unset) {
        if (unset) {
            this.modified = false;
            this.querySelector(".modified-div").classList.add("hidden-div");
            // this.querySelector(".save-track-button").classList.add("hidden-menu-button");
        } else {
            this.modified = true;
            this.querySelector(".modified-div").classList.remove("hidden-div");
            // this.querySelector(".save-track-button").classList.remove("hidden-menu-button");
        }
    }

    setSelection(clear) {
        const rangeSelectDiv = this.querySelector(".waveform-range-select");
        const waveformTrack = this.querySelector(".waveform-track");
        const trackEditRangeDiv = this.querySelector(".track-edit-range-div");

        // hide shift input in any case
        const trackEditNumberDiv = this.querySelector(".track-edit-number-div");
        trackEditNumberDiv.classList.add("hidden-div");

        if (clear) {
            this.selectStartPct = null;
            this.selectEndPct = null;
            rangeSelectDiv.classList.add("hidden-div");
            rangeSelectDiv.style.left = 0;
            rangeSelectDiv.style.width = 0;
            trackEditRangeDiv.classList.add("hidden-div");
            // this.toggleEditDiv("hide");
        } else {
            rangeSelectDiv.classList.remove("hidden-div");
            rangeSelectDiv.style.left = this.selectStartPct * parseFloat(waveformTrack.style.width) + "px";
            rangeSelectDiv.style.width = (this.selectEndPct - this.selectStartPct) * parseFloat(waveformTrack.style.width) + "px";
            trackEditRangeDiv.classList.remove("hidden-div");
        }
    }

    toggleEditDiv(mode) {
        if (mode === "show") {
            this.querySelector(".track-edit-div").classList.remove("hidden-div");
        } else if (mode === "hide") {
            this.querySelector(".track-edit-div").classList.add("hidden-div");
        } else {
            this.querySelector(".track-edit-div").classList.toggle("hidden-div");
        }
    }

    setMuted(value) {
        this.querySelector(".mute-checkbox").checked = value;
    }

    isMuted() {
        // console.log(this.getAttribute("title") + " muted?: " + this.querySelector(".mute-checkbox").checked);
        return this.querySelector(".mute-checkbox").checked;
    }

    playTrack(volume, withDelay) {
        if (this.hasAudio() && !this.isMuted() && !this.markedForDeletion) {
            if (volume) {
                this.wavesurfer.setVolume(volume);
            }
            if (this.selectStartPct && this.selectEndPct) {
                this.wavesurfer.play(this.selectStartPct * this.duration, this.selectEndPct * this.duration);
            }
            this.wavesurfer.play();
        }
    }

    stopTrack() {
        if (this.wavesurfer) {
            this.wavesurfer.stop();
        }
    }

    pauseTrack() {
        if (this.wavesurfer && this.wavesurfer.isPlaying()) {
            this.wavesurfer.pause();
        }
    }

    async saveTrack() {
        // (re)encode blob as webm for saving to S3
        await encodeBlobToWebm(this);

        await uploadAudioToS3(this.recordedBlob, this.getAttribute("filename"));
        this.setAttribute("saved", "true");
        // unset modified
        this.setModified(true);
    }

    async midify() {

        // get the channel data from the blob at the sampleRate required by Essentia
        const ctx = new AudioContext({ sampleRate: 44100 });
        const audioBuffer = await ctx.decodeAudioData(await this.recordedBlob.arrayBuffer());
        ctx.close();
        const channelData = audioBuffer.getChannelData(0);

        // get channel data from the wavesurfer object (might be wrong sampleRate for essentia)
        // const audioBuffer = this.wavesurfer.getDecodedData();
        // const channelData = audioBuffer.getChannelData(0);

        const myRhythm = await analyzeRhythm(channelData, (value) => {
            console.log(`progress: ${value}`)
        });
        const myKey = await analyzeKey(channelData, (value) => {
            console.log(`progress: ${value}`)
        });
        const myMelody = await analyzeMelody(channelData, (value) => {
            console.log(`progress: ${value}`)
        });

        const midiData = {
            ...myMelody,
            "bpm": myRhythm.bpm,
            "key": `${myKey.key} ${myKey.scale}`
        }

        console.log(midiData);

        // save midiData!!
        this.midiData = midiData;

    }


    attachListeners() {

        const parentSong = this.closest("song-div");

        // for selecting a range in the track
        let touchTimer = null;   // for reducing touchscreen sensitivity
        let startTouchX, startTouchY;
        let selecting = false;
        // flag to distinguish click from range set
        let moved = false;

        let selectLeft, selectRight;
        const waveformTrack = this.querySelector(".waveform-track");

        // dots menu
        const dotsMenuWrap = this.querySelector(".dots-menu-wrap");

        const instrumentPopover = this.querySelector(".instrument-popover")

        // have track names scroll over contents on mouseover
        const titleInput = this.querySelector(".title-input");
        titleInput.addEventListener("mouseenter", () => {
            if (titleInput.scrollWidth > titleInput.clientWidth) {
                animateScroll(titleInput, titleInput.scrollWidth - titleInput.clientWidth);
            }
        });
        titleInput.addEventListener("mouseleave", () => {
            const titleInput = this.querySelector(".title-input");
            animateScroll(titleInput, 0);
        });

        // suppress contextmenu on long touchscreen press on a waveform
        this.addEventListener("contextmenu", (e) => {
            if (e.target.closest(".waveform-track")) {
                e.preventDefault();
            }
        });

        // event for setting selection start/end on tab away
        this.addEventListener("focusout", (e) => {
            if (e.target.closest(".select-time-input")) {
                // console.log("WE'VE GOT A RANGE CHANGE MEN!!!!");
                const timeStartInput = this.querySelector(".select-time-start");
                const timeEndInput = this.querySelector(".select-time-end");

                if (parseFloat(timeStartInput.value) <= parseFloat(timeEndInput.value)) {
                    this.selectStartPct = Math.max(0, parseFloat(timeStartInput.value) / this.duration);
                    this.selectEndPct = Math.min(1, parseFloat(timeEndInput.value) / this.duration);
                    // console.log(this.selectStartPct, this.selectEndPct);
                    this.setSelection();
                }
            }
        });

        this.addEventListener("click", async (e) => {
            if (e.target.closest(".play-track-button")) {
                e.preventDefault();
                if (this.wavesurfer) {
                    this.playTrack(this.volumeFactor);
                }
            } else if (e.target.closest(".stop-track-button")) {
                e.preventDefault();
                this.stopTrack();
            } else if (e.target.closest(".midify-track-button")) {
                e.stopPropagation();
                instrumentPopover.classList.toggle("hidden-div");
            } else if (e.target.closest(".instrument-popover")) {
                e.preventDefault();
                console.log("midify track please!");

                instrumentPopover.classList.add("hidden-div");

                const instrumentButton = e.target.closest("[data-instrument]");
                const instrument = instrumentButton.dataset.instrument;

                if (!this.midiData) await this.midify();

                const midiBlobUrl = await midifyTrack(this.midiData, instrument);
                const midiTrack = document.createElement("song-track");
                const timeStamp = `${Date.now()}`;
                const createdBy = this.getAttribute("created-by");
                const createdByName = this.getAttribute("created-by-name");
                midiTrack.setAttribute("trackId", timeStamp);
                midiTrack.setAttribute("filename", appendToFilename(this.getAttribute("filename"),`midi-${timeStamp}`));
                // create a url for the audio blob
                midiTrack.setAttribute("blobUrl", midiBlobUrl);
                midiTrack.setAttribute("title", this.getAttribute("title") + ` (midified ${instrument})`);
                midiTrack.setAttribute("description", `Midified version of ${this.getAttribute("title")}`);
                midiTrack.setAttribute("created-by", createdBy);
                midiTrack.setAttribute("created-by-name", createdByName);
                midiTrack.setAttribute("saved", "false");
                // add the dupTrack below this track
                // console.log(midiTrack);
                this.after(midiTrack);
            } else if (e.target.closest(".ai-track-button")) {
                e.preventDefault();

                // reveal the overlay
                const inputOverlay = this.querySelector(".input-overlay");
                inputOverlay.classList.remove("hidden-div");

            } else if (e.target.closest(".ai-cancel-button")) {

                // remove the overlay and do nothing
                const inputOverlay = this.querySelector(".input-overlay");
                inputOverlay.classList.add("hidden-div");

            } else if (e.target.closest(".ai-submit-button")) {

                // remove the overlay and get the text
                const inputOverlay = this.querySelector(".input-overlay");
                inputOverlay.classList.add("hidden-div");

                const aiInstructionText = this.querySelector(".input-overlay-input").value;
                console.log(aiInstructionText);

                // remove the AI button and start spinning until the job is done
                const aiTrackButton = this.querySelector(".ai-track-button");
                const aiSpinnerDiv = this.querySelector(".ai-spinner-div");

                aiTrackButton.classList.add("hidden-button");
                aiSpinnerDiv.classList.remove("hidden-div");

                if (!this.midiData) await this.midify();

                const csrfToken = document.querySelector('meta[name="csrf-token"]').content;
                const { cerebras, blobUrl } = await aiTrack(this.midiData, aiInstructionText, csrfToken);

                const midiTrack = document.createElement("song-track");
                const timeStamp = `${Date.now()}`;
                const createdBy = this.getAttribute("created-by");
                const createdByName = this.getAttribute("created-by-name");
                midiTrack.setAttribute("trackId", timeStamp);
                midiTrack.setAttribute("filename", appendToFilename(this.getAttribute("filename"), `ai-${timeStamp}`));
                // create a url for the audio blob
                midiTrack.setAttribute("blobUrl", blobUrl);
                midiTrack.setAttribute("title", this.getAttribute("title") + " (ai accompaniment)");
                midiTrack.setAttribute("description", cerebras.description);
                midiTrack.setAttribute("created-by", createdBy);
                midiTrack.setAttribute("created-by-name", createdByName);
                midiTrack.setAttribute("saved", "false");
                // add the midiTrack below this track
                // console.log(midiTrack);
                this.after(midiTrack);

                aiTrackButton.classList.remove("hidden-button");
                aiSpinnerDiv.classList.add("hidden-div");

            } else if (e.target.closest(".dots-button")) {
                e.preventDefault();
                dotsMenuWrap.classList.toggle("open-menu");
            } else if (e.target.closest(".duplicate-button")) {
                e.preventDefault();
                console.log("duplicate the whole track please");
                const dupTrack = document.createElement("song-track");
                const timeStamp = `${Date.now()}`;
                const createdBy = this.getAttribute("created-by");
                const createdByName = this.getAttribute("created-by-name");
                dupTrack.setAttribute("trackId", timeStamp);
                dupTrack.setAttribute("filename", appendToFilename(this.getAttribute("filename"), `copy-${timeStamp}`));
                // create a url for the audio blob
                // TODO: duplicate the in-memory state (from the wavesurfer object?), not the saved file
                dupTrack.setAttribute("blobUrl", URL.createObjectURL(this.recordedBlob));
                dupTrack.setAttribute("title", this.getAttribute("title") + " (copy)");
                dupTrack.setAttribute("description", this.getAttribute("description"));
                dupTrack.setAttribute("created-by", createdBy);
                dupTrack.setAttribute("created-by-name", createdByName);
                dupTrack.setAttribute("saved", "false");
                // add the dupTrack below this track
                // console.log(dupTrack);
                this.after(dupTrack);
                // close the dots menu
                dotsMenuWrap.classList.remove("open-menu");
            } else if (e.target.closest(".save-track-button")) {
                // obsolete ... only save tracks on song save (otherwise messy with S3 storing orphan tracks)
                // e.preventDefault();
                // this.saveTrack();
                // // close the dots menu
                // dotsMenuWrap.classList.remove("open-menu");
            } else if (e.target.closest(".description-button")) {

                const isOwner = this.getAttribute("created-by") === userid;

                const descriptionDiv = parentSong.querySelector(".description-div");

                const descriptionTitleInput = parentSong.querySelector(".description-title-input");
                const descriptionTextarea = parentSong.querySelector(".description-textarea");

                descriptionTitleInput.value = `${this.getAttribute("title")}`;
                descriptionTextarea.value = this.getAttribute("description");

                descriptionTitleInput.readOnly = !isOwner;
                descriptionTitleInput.tabIndex = isOwner ? 0 : -1;

                descriptionTextarea.readOnly = !isOwner;
                descriptionTextarea.tabIndex = isOwner ? 0 : -1;

                descriptionTitleInput.classList.toggle("non-interactive", !isOwner);
                descriptionTextarea.classList.toggle("non-interactive", !isOwner);

                const closeButton = descriptionDiv.querySelector("button");
                descriptionDiv.classList.remove("hidden-div");

                closeButton.addEventListener("click", (e) => {
                    descriptionDiv.classList.add("hidden-div");

                    if (isOwner) {
                        // assign the title and description
                        this.setAttribute("title", descriptionTitleInput.value);
                        this.setAttribute("description", descriptionTextarea.value);
                        // render the title in the main view
                        const titleInput = this.querySelector(".title-input");
                        titleInput.value = descriptionTitleInput.value;
                    }

                }, {"once": true});

                dotsMenuWrap.classList.remove("open-menu");
                if (this instanceof NewTrack) {
                    descriptionTitleInput.focus();
                    descriptionTitleInput.select();
                }
            } else if (e.target.closest(".delete-track-button")) {
                e.preventDefault();
                const deleteTrackButton = this.querySelector(".delete-track-button");
                const confirmDeleteTrackButton = this.querySelector(".confirm-delete-track-button");
                deleteTrackButton.classList.add("hidden-menu-button");
                confirmDeleteTrackButton.classList.remove("hidden-menu-button");
                // clear any pending Timeouts (shouldn't happen)
                if (this._confirmTimeout) clearTimeout(this._confirmTimeout);
                this._confirmTimeout = setTimeout(() => {
                    deleteTrackButton.classList.remove("hidden-menu-button");
                    confirmDeleteTrackButton.classList.add("hidden-menu-button");
                }, 2000);
            } else if (e.target.closest(".confirm-delete-track-button")) {
                e.preventDefault();
                if (this.getAttribute("saved") === "true") {
                    // mark for deletion and only delete on song save
                    this.markedForDeletion = true;
                    // await deleteAudioFromS3(this.getAttribute("filename"));
                    // hide it from view but don't remove it so clean up can delete it on song save
                    this.hide();
                } else {
                    // not saved, so just remove it
                    this.remove();
                }
            } else if (e.target.closest(".show-envelope-button")) {

                const audioBuffer = this.wavesurfer.getDecodedData();
                const channelData = audioBuffer.getChannelData(0);
                const { envelope, frameRate } = computeAmplitudeEnvelope(channelData, audioBuffer.sampleRate, 50, 200);
                // console.log(frameRate);
                // console.log(envelope);

                const scratchCanvasDiv = parentSong.querySelector(".scratch-canvas-div");
                scratchCanvasDiv.querySelector(".canvas-title").textContent = `${this.getAttribute("title")} -- ENERGY ENVELOPE`;
                const canvas = scratchCanvasDiv.querySelector("canvas");
                // canvas.width = parseInt(this.querySelector(".waveform-track").style.width);
                const closeButton = scratchCanvasDiv.querySelector("button");
                scratchCanvasDiv.classList.remove("hidden-div");
                drawEnvelope(canvas, envelope, frameRate);
                closeButton.addEventListener("click", (e) => {
                    scratchCanvasDiv.classList.add("hidden-div");
                }, {"once": true});
                dotsMenuWrap.classList.remove("open-menu");

            } else if (e.target.closest(".loop-button")) {
                e.preventDefault();
                await editTrack(this, this.selectStartPct, this.selectEndPct, "loop");
            } else if (e.target.closest(".clear-button")) {
                e.preventDefault();
                await editTrack(this, this.selectStartPct, this.selectEndPct, "clear");
            } else if (e.target.closest(".shift-button")) {
                e.preventDefault();
                const trackEditNumberDiv = this.querySelector(".track-edit-number-div");
                trackEditNumberDiv.classList.remove("hidden-div");
            } else if (e.target.closest(".apply-shift-button")) {
                e.preventDefault();
                const shift = parseFloat(this.querySelector(".shift-time").value);
                // console.log(`You want to shift by ${shift} seconds, really??`);
                await editTrack(this, shift, null, "shift");
            }
        });
        this.addEventListener("pointerdown", (e) => {
            if (e.target.closest(".waveform-track") || e.target.closest(".waveform-range-select")) {
                e.preventDefault();
                // set moved to false until pointer moves (i.e. not just a click)
                moved = false;
                startTouchX = e.clientX;
                startTouchY = e.clientY;

                if (e.pointerType === "touch") {
                    // on touch screen, require a brief hold before starting select (otherwise assume just scrolling)
                    touchTimer = setTimeout(() => {
                        selecting = true;
                        // navigator.vibrate?.(10);
                    }, 400);
                } else {
                    // just mouse so start selecting
                    selecting = true;
                }
                // set selecting start
                const waveformTrackRect = waveformTrack.getBoundingClientRect();
                selectLeft = e.clientX - waveformTrackRect.left;
            }
        });
        this.addEventListener("pointerup", (e) => {
            if (e.target.closest(".waveform-track") || e.target.closest(".waveform-range-select")) {
                e.preventDefault();
                clearTimeout(touchTimer);
                touchTimer = null;
                selecting = false;
                if (moved) {
                    // fix the selection
                    // console.log(this.selectStartPct * this.duration, this.selectEndPct * this.duration);
                    // show edit div:
                    this.toggleEditDiv("show");
                } else {
                    // treat as a click: clear selection if any, toggle edit menu
                    e.preventDefault();
                    this.setSelection(true);
                    selectLeft = null;
                    selectRight = null;
                    this.selectStartPct = null;
                    this.selectEndPct = null;
                    // toggle edit div:
                    this.toggleEditDiv("hide");
                }
            }
        });
        this.addEventListener("pointermove", (e) => {
            if (selecting) {
                e.preventDefault();
                const waveformTrackRect = waveformTrack.getBoundingClientRect();
                if (e.clientX > selectLeft + waveformTrackRect.left) {
                    moved = true;
                    selectRight = Math.min(parseFloat(waveformTrack.style.width), e.clientX - waveformTrackRect.left);
                    // enable editing buttons (clip, crop)
                    this.selectStartPct = selectLeft / waveformTrackRect.width;
                    this.selectEndPct = selectRight / waveformTrackRect.width;
                    this.setSelection();
                    // calculate start/end times
                    const startTime = this.selectStartPct * this.duration;
                    const endTime = this.selectEndPct * this.duration;
                    this.querySelector(".select-time-start").value = `${startTime.toFixed(1)}`;
                    this.querySelector(".select-time-end").value = `${endTime.toFixed(1)}`;
                    this.toggleEditDiv("show");
                } else {
                    if (touchTimer) {
                        const dx = e.clientX - startTouchX;
                        const dy = e.clientY - startTouchY;
                        if (Math.hypot(dx, dy) > 10) {
                            // user is scrolling, cancel the hold
                            clearTimeout(touchTimer);
                            touchTimer = null;
                        }
                    }
                    // cancel region
                    moved = false;
                    // clear the selection and hide the edit menu
                    this.setSelection(true);
                    selectRight = null;
                }
            } else {
                // not selecting, clear timeout if necessary
                clearTimeout(touchTimer);
            }
        });
    }

}

customElements.define("song-track", SongTrack);


class NewTrack extends SongTrack {

    connectedCallback() {
        super.connectedCallback();
    }

    render() {
        super.render();
        // expose the track record button panel
        const trackRecordButtons = this.querySelector(".track-record-buttons");
        trackRecordButtons.classList.remove("hidden-div");
        // Add the extra bits a new track needs
        const trackDetail = this.querySelector(".track-detail");
        trackDetail.innerHTML += `
            <div class="record-overlay full-overlay hidden-div">
                <div class="count-down-div hidden-div"></div>
                <canvas class="recording-visualizer-canvas invisible-div"></canvas>
                <div class="record-stop-button-div invisible-div">
                    <button class="swm-button record-stop-button" type="button" disabled>Stop</button>
                </div>
            </div>
        `;
    }

    async initWaveform() {
        this.wavesurfer = null;
        this.recorder = await makeRecorder(this);
    }

    setReadOnly() {
        // new track can have description etc. edited
        return "";
    }

    stopTrack() {
        super.stopTrack();
        if (this.wavesurfer && this.recorder.isRecording()) {
            this.recorder.stop();
        }
    }

    attachListeners() {
        super.attachListeners();

        const parentSong = this.closest("song-div");

        let counter;
        let metronome = null;
        let playMetronome = null;
        let spaceHandler = null;

        // stop recording
        const stopRecording = () => {
            const playOtherTracks = parentSong.querySelector(".play-record-checkbox").checked;

            this.stopTrack();
            if (playOtherTracks) {
                parentSong.tracks.forEach((track) => {
                    if (track !== this) {
                        track.stopTrack();
                    }
                });
                counter = 0;
            }

            // hide the record overlay
            const recordOverlay = this.querySelector(".record-overlay");
            recordOverlay.classList.add("hidden-div");

            const recordStopButtonDiv = this.querySelector(".record-stop-button-div");
            recordStopButtonDiv.classList.add("invisible-div");

            // remove the spaceHandler listener regardless of how recording session was ended
            this.removeEventListener("keydown", spaceHandler);
        };

        // to stop recording with space bar
        spaceHandler = (e) => {
            if (e.code === "Space") {
                e.preventDefault(); // stop page scroll
                clearInterval(this._countDown);
                this.recorder.stop();
                if (playMetronome) metronome.stop();
                stopRecording();
            }
        };

        this.addEventListener("click", async (e) => {

            if (e.target.closest(".record-button")) {

                // prepare to play other tracks
                const playOtherTracksVolume = Number(parentSong.querySelector(".play-record-volume-slider").value / 100);
                const bpmInput = parentSong.querySelector(".bpm-input");
                const timeSignatureSelect = parentSong.querySelector(".time-signature-select");

                counter = 0;
                e.preventDefault();
                // await this.initRecorder();

                // expose the record overlay
                const recordOverlay = this.querySelector(".record-overlay");
                recordOverlay.classList.remove("hidden-div");

                this.addEventListener("keydown", spaceHandler);

                const recordStopButton = this.querySelector(".record-stop-button");
                const recordStopButtonDiv = this.querySelector(".record-stop-button-div");
                recordStopButtonDiv.classList.add("invisible-div");

                // start count down
                let beatsPerMeasure = parseInt(timeSignatureSelect.value);
                const countDownDiv = this.querySelector(".count-down-div");
                countDownDiv.classList.remove("hidden-div");
                const bpm = Math.abs(Number(bpmInput.value));
                const tempo = 1000 * 60 / Math.floor(bpm);
                // get ready message
                const baseText = `Get ready (in ${beatsPerMeasure}) . . . `;
                countDownDiv.innerHTML = `${baseText}<BR>&nbsp;`;

                // prepare metronome
                playMetronome = parentSong.querySelector(".metronome-checkbox").checked;
                if (playMetronome) {
                    metronome = createDrumLoop(beatsPerMeasure, bpm);
                }

                const playOtherTracks = parentSong.querySelector(".play-record-checkbox").checked;

                this._countDown = setInterval(async () => {
                    // start metronome if selected
                    if (playMetronome) {
                        metronome.start();
                    }
                    counter++;
                    countDownDiv.innerHTML = `${baseText}<BR>${(counter - 1) % beatsPerMeasure + 1}`;
                    if (counter + 1 === beatsPerMeasure) {
                        // start recording two beats before count finishes
                        // (expecting to zero-out the first second or so for calibration)
                        await this.recorder.start();
                        if (playOtherTracks) {
                            parentSong.tracks.forEach((track) => {
                                if (track !== this) {
                                    track.playTrack(playOtherTracksVolume * track.volumeFactor);
                                }
                            });
                        }
                        this.setModified();
                    } else if (counter === beatsPerMeasure) {
                        recordStopButton.disabled = false;
                        recordStopButtonDiv.classList.remove("invisible-div");
                    }
                    if (counter - 1 > beatsPerMeasure) {
                        countDownDiv.innerHTML = `<BR>${(counter - 1) % beatsPerMeasure + 1}`;
                    }
                    if (counter > beatsPerMeasure && !((counter - 1) % beatsPerMeasure)) {
                        recordOverlay.classList.add("flash-div");
                    } else {
                        recordOverlay.classList.remove("flash-div");
                    }
                }, tempo);
            } else if (e.target.closest(".record-stop-button")) {
                console.log("STOPPING RECORDING!!!!");
                this.recorder.stop();
                if (playMetronome) metronome.stop();
                clearInterval(this._countDown);
                stopRecording();
            }

        });
    }

}

customElements.define("new-track", NewTrack);