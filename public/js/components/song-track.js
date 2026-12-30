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
    drawEnvelope,
    drawMidiCanvas,
    setMidiMarks,
    lerpColor,
    setupMidiPlayer
} from "../utils.js";

import {
    analyzeRhythm,
    analyzeKey,
    analyzeMelody
} from "../worker-manager.js";

import {
    animateScroll
} from "../global-utils.js";

import { AudioPlayer } from "../audio-player.js";

import { ProgressBar } from "../progress-bar.js";

// import Tone.js library
import * as Tone from "https://esm.sh/tone@15.5.54";

const userid = document.querySelector('meta[name="userid"]').content;
const username = document.querySelector('meta[name="username"]').content;

class SongTrack extends HTMLElement {
    // can omit constructor if not using Shadow DOM
    // constructor() {
    //    super();
    //}

    // resolve this promise when audio data is loaded
    #readyResolve;
    ready = new Promise(r => this.#readyResolve = r);

    connectedCallback() {
        this.render();
        this.initWaveform(this.blob);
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
        const hasMidi = this.midiData || this.hasAttribute("midiData");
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
                    <input type="range" min="0" max="1" step="0.1" value="${volume}" class="swm-slider track-volume-slider">
                    <div class="track-detail-head-div">
                        <div>
                            <div>
                                <input class="title-input description-button" type="text" value="${title}" readonly tabindex="-1" title="">
                            </div>
                            <div>
                                Created by: ${createdByName}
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
                            <button class="description-button">Description</button>
                            <button class="delete-track-button ${!isOwner ? 'hidden-menu-button' : ''}">Delete</button>
                            <button class="confirm-delete-track-button hidden-menu-button">Confirm</button>
                            <button class="show-envelope-button">Show envelope...</button>
                            <button class="midify-track-button">[Re]Midify</button>
                            <button class="edit-midi-button ${(!isOwner || !hasMidi) ? 'hidden-menu-button' : ''}">Edit Midi...</button>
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
                            <button class="swm-button midi-instrument-button ${!hasMidi ? 'hidden-button' : ''}" type="button">Midi</button>
                            <div class="hidden-div instrument-popover popover">
                                <button class="popover-item" data-instrument="piano">&#x1F3B9; Piano</button>
                                <button class="popover-item" data-instrument="violin">&#x1F3BB; Violin</button>
                                <button class="popover-item" data-instrument="cello">&#x1F3BB; Cello</button>
                                <button class="popover-item" data-instrument="guitar_acoustic">&#x1F3B8; Acoustic Guitar</button>
                                <button class="popover-item" data-instrument="flute">&#x1FA88; Flute</button>
                                <button class="popover-item" data-instrument="saxophone">&#x1F3B7; Sax</button>
                                <button class="popover-item" data-instrument="guitar_nylon">&#x1F3B8; Nylon Guitar</button>
                                <button class="popover-item" data-instrument="synth">&#x1F3B9; Synth</button>
                            </div>
                            <button class="swm-button ai-track-button ${!hasMidi ? 'hidden-button' : ''}" type="button">AI</button>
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

    async initWaveform(blob) {
        if (blob) {
            // e.g. if copied from another track
            this.recordedBlob = blob;
            // the copy is by-definition modified
            this.setTrackModified();
        } else {
            const filename = this.getAttribute("filename");
            if (!filename) return;
            this.recordedBlob = await loadAudioBlob(filename);
            // loaded from disk, so initially not modified
            this.setTrackModified(false);
        }
        this.wavesurfer = makeWaveSurfer(this, this.recordedBlob);
        const arrayBuffer = await this.recordedBlob.arrayBuffer();
        this.audioBuffer = await Tone.context.decodeAudioData(arrayBuffer);
        this.trackPlayer = new AudioPlayer(this.audioBuffer);

        // resolve the promise
        this.#readyResolve();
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

    setMetadataModified(set=true) {
        this.metadataModified = set;
        this.querySelector(".modified-div").classList.toggle("hidden-div", !set);
    }

    setTrackModified(set=true) {
        this.trackModified = set;
        this.querySelector(".modified-div").classList.toggle("hidden-div", !set);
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
            this.trackPlayer.play();
            // if (volume) {
            //     this.wavesurfer.setVolume(volume);
            // }
            // if (this.selectStartPct && this.selectEndPct) {
            //     this.wavesurfer.play(this.selectStartPct * this.duration, this.selectEndPct * this.duration);
            // }
            // this.wavesurfer.play();
        }
    }

    stopTrack() {
        this.trackPlayer.pause();
        // if (this.wavesurfer) {
        //     this.wavesurfer.stop();
        // }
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

        this.querySelector(".midi-instrument-button").classList.remove("hidden-button");
        this.querySelector(".ai-track-button").classList.remove("hidden-button");
    }


    attachListeners() {

        const parentSong = this.closest("song-div");

        // controllers for removing listenerd when dialogs close
        let midiEditorController = null;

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
            } else if (e.target.closest(".midi-instrument-button")) {
                e.stopPropagation();
                instrumentPopover.classList.toggle("hidden-div");
            } else if (e.target.closest(".instrument-popover")) {
                e.preventDefault();
                console.log("midify track please!");

                instrumentPopover.classList.add("hidden-div");

                const instrumentButton = e.target.closest("[data-instrument]");
                const instrument = instrumentButton.dataset.instrument;

                const midiBlob = await midifyTrack(this.midiData, instrument);

                const midiTrack = document.createElement("song-track");
                const timeStamp = `${Date.now()}`;
                midiTrack.setAttribute("trackId", timeStamp);
                midiTrack.setAttribute("filename", appendToFilename(this.getAttribute("filename"),`midi-${timeStamp}`));
                // create a url for the audio blob
                midiTrack.blob = midiBlob;
                midiTrack.setAttribute("title", this.getAttribute("title") + ` (midified ${instrument})`);
                midiTrack.setAttribute("description", `Midified version of ${this.getAttribute("title")}`);
                midiTrack.setAttribute("created-by", userid);
                midiTrack.setAttribute("created-by-name", username);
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
                const { cerebras, blob } = await aiTrack(this.midiData, aiInstructionText, csrfToken);

                const midiTrack = document.createElement("song-track");
                const timeStamp = `${Date.now()}`;
                const createdBy = this.getAttribute("created-by");
                const createdByName = this.getAttribute("created-by-name");
                midiTrack.setAttribute("trackId", timeStamp);
                midiTrack.setAttribute("filename", appendToFilename(this.getAttribute("filename"), `ai-${timeStamp}`));
                // create a url for the audio blob
                midiTrack.blob = blob;
                midiTrack.setAttribute("title", this.getAttribute("title") + " (ai accompaniment)");
                const trackDescription = `${cerebras.description}\n\nCHORDS:\n${JSON.stringify(cerebras.chordProgression)}`;
                midiTrack.setAttribute("description", trackDescription);
                midiTrack.midiData = cerebras.midiSequence;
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
                dupTrack.setAttribute("trackId", timeStamp);
                dupTrack.setAttribute("filename", appendToFilename(this.getAttribute("filename"), `copy-${timeStamp}`));
                // create a url for the audio blob
                // TODO: duplicate the in-memory state (from the wavesurfer object?), not the saved file
                dupTrack.blob = this.recordedBlob;
                dupTrack.setAttribute("title", this.getAttribute("title") + " (copy)");
                dupTrack.setAttribute("description", this.getAttribute("description"));
                dupTrack.setAttribute("created-by", userid);
                dupTrack.setAttribute("created-by-name", username);
                dupTrack.setAttribute("saved", "false");
                if (this.midiData) {
                    dupTrack.setAttribute("midiData",  JSON.stringify(this.midiData));
                }
                // add the dupTrack below this track
                // console.log(dupTrack);
                this.after(dupTrack);
                console.log(dupTrack.midiData);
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

                const descriptionDialog = parentSong.querySelector(".description-dialog");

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

                const closeButton = descriptionDialog.querySelector("button");
                descriptionDialog.showModal();
                const descriptionText = this.getAttribute("description");
                const titleText = this.getAttribute("title");

                closeButton.addEventListener("click", (e) => {
                    descriptionDialog.close();

                    if (isOwner) {
                        // assign the title and description
                        this.setAttribute("title", descriptionTitleInput.value);
                        this.setAttribute("description", descriptionTextarea.value);
                        if (descriptionText !== descriptionTextarea.value || titleText !== descriptionTitleInput.value) {
                            this.setMetadataModified();
                        }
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

            } else if (e.target.closest(".midify-track-button")) {
                this.midify();
                dotsMenuWrap.classList.remove("open-menu");
            } else if (e.target.closest(".edit-midi-button")) {

                const midiEditorOverlayDialog = parentSong.querySelector(".midi-editor-overlay");

                // Element editor popover
                const elementEditorPopover = midiEditorOverlayDialog.querySelector(".midi-editor-element-editor-popover");
                // inputs for editing midi notes
                const noteInput = elementEditorPopover.querySelector(".midi-editor-element-note");
                const onsetInput = elementEditorPopover.querySelector(".midi-editor-element-onset");
                const durationInput = elementEditorPopover.querySelector(".midi-editor-element-duration");
                const volumeInput = elementEditorPopover.querySelector(".midi-editor-element-volume");
                // preview button
                const previewButton = elementEditorPopover.querySelector(".midi-editor-preview-element-button");
                const playOriginalButton = elementEditorPopover.querySelector(".midi-editor-playoriginal-element-button");

                midiEditorController?.abort();  // kills all listeners from the previous open
                midiEditorController = new AbortController();

                // kill listeners when the dialog closes
                midiEditorOverlayDialog.addEventListener("close", () => {
                    midiEditorController?.abort();
                }, { signal: midiEditorController.signal });

                const midiData = structuredClone(this.midiData);
                midiData.deletions = new Set();

                const audioBuffer = this.wavesurfer.getDecodedData();
                const midiEditorCanvasWrapper = midiEditorOverlayDialog.querySelector(".midi-editor-canvas-wrapper");
                midiEditorOverlayDialog.showModal();
                const tAxisX = 40;
                const topMargin = 50;
                const barHeight = 8;
                const barsPerSecond = 10;
                const pixelsPerSecond = barHeight * barsPerSecond;

                const quietColour = [255, 182, 193];
                const loudColour = [139, 0, 0];

                drawMidiCanvas(audioBuffer, midiEditorCanvasWrapper, tAxisX, topMargin, barHeight, barsPerSecond);
                setMidiMarks(
                    midiData,
                    midiEditorCanvasWrapper, tAxisX, topMargin,
                    barHeight * barsPerSecond,
                    quietColour, loudColour
                );

                let progressBar = null;

                // rerun setup if window size changes
                let resizeTimeout;
                window.addEventListener("resize", () => {
                    clearTimeout(resizeTimeout);
                    resizeTimeout = setTimeout(() => {
                        drawMidiCanvas(audioBuffer, midiEditorCanvasWrapper, tAxisX, topMargin, barHeight, barsPerSecond);
                        setMidiMarks(
                            midiData,
                            midiEditorCanvasWrapper, tAxisX, topMargin,
                            barHeight * barsPerSecond,
                            quietColour, loudColour
                        );
                    }, 150);
                }, { "signal": midiEditorController.signal });

                // instrument selector
                const instrumentPopover = midiEditorOverlayDialog.querySelector(".instrument-popover");
                instrumentPopover.classList.add("hidden-div");

                dotsMenuWrap.classList.remove("open-menu");

                const selectInstrumentButton = midiEditorOverlayDialog.querySelector(".midi-editor-select-instrument");
                let instrument = selectInstrumentButton.dataset.instrument || "piano";
                let midiPlayer = null;

                // player for the track itself
                const playTrackCheckbox = midiEditorOverlayDialog.querySelector(".play-track-checkbox");
                const trackPlayer = new AudioPlayer(this.audioBuffer);

                // to suppress doubled preview on double-click on midi elements
                let lastPreview = 0;

                midiEditorOverlayDialog.addEventListener("click", async (e) => {
                    // hide element editor on any click
                    // const elementEditorPopover = midiEditorOverlayDialog.querySelector(".midi-editor-element-editor-popover");
                    // if (!elementEditorPopover.classList.contains("hidden-div")
                    //     && !elementEditorPopover.contains(e.target)) {
                    //     elementEditorPopover.classList.add("hidden-div");
                    // }

                    if (e.target.closest(".cancel-button")) {
                        if (midiPlayer) midiPlayer.stop();
                        if (trackPlayer) trackPlayer.dispose();
                        midiEditorOverlayDialog.close();
                    } else if (e.target.closest(".save-button")) {
                        if (midiPlayer) midiPlayer.stop();
                        if (trackPlayer) trackPlayer.dispose();
                        // apply deletions to midiData array
                        for (let ii = midiData.notes.length - 1; ii >= 0; ii--) {
                            if (midiData.deletions?.has(ii)) {
                                midiData.notes.splice(ii, 1);
                                midiData.durations.splice(ii, 1);
                                midiData.volumes.splice(ii, 1);
                                midiData.onsets.splice(ii, 1);
                            }
                        }
                        delete midiData.deletions;
                        // assign the modified midiData to the track
                        this.midiData = midiData;
                        midiEditorOverlayDialog.close();
                    } else if (e.target.closest(".midi-editor-select-instrument")) {
                        e.stopPropagation();
                        instrumentPopover.classList.toggle("hidden-div");
                    } else if (e.target.closest(".instrument-popover")) {
                        const instrumentButton = e.target.closest("[data-instrument]");
                        selectInstrumentButton.textContent = instrumentButton.textContent;
                        instrument = instrumentButton.dataset.instrument;
                        selectInstrumentButton.dataset.instrument = instrument;
                        instrumentPopover.classList.add("hidden-div");
                    } else if (e.target.closest(".play-midi-button")) {
                        midiEditorCanvasWrapper.scrollTop = 0;
                        Tone.start();
                        // const progressBar = midiEditorOverlayDialog.querySelector(".midi-editor-progress-bar-div");
                        if (midiPlayer) midiPlayer.stop();
                        if (progressBar) progressBar.reset();
                        midiPlayer = await setupMidiPlayer(midiData, instrument);
                        progressBar = new ProgressBar(
                            Tone.getTransport(), midiEditorCanvasWrapper, "vertical", tAxisX, topMargin,
                            pixelsPerSecond, 100, midiEditorController
                        );

                        progressBar.show();
                        midiPlayer.start();
                    } else if (e.target.closest(".pause-midi-button")) {
                        if (midiPlayer) {
                            const transport = Tone.getTransport();
                            if (transport.state === "started") {
                                transport.pause();
                            } else {
                                if (midiPlayer.getInstrument() !== instrument) await midiPlayer.setInstrument(instrument);
                                transport.start("+0.1");
                            }
                        }
                    } else if (e.target.closest(".stop-midi-button")) {
                        if (midiPlayer) {
                            const transport = Tone.getTransport();
                            transport.stop();
                        }
                    } else if (e.target.closest(".midi-editor-midi-element")) {
                        const previewNow = performance.now();
                        if (previewNow - lastPreview < 200) return; // skip the 2nd click of a double
                        lastPreview = previewNow;

                        const whichMidi = e.target.closest(".midi-editor-midi-element").dataset.index;
                        if (!midiPlayer) midiPlayer = await setupMidiPlayer(midiData, instrument);
                        if (midiPlayer.getInstrument() !== instrument) await midiPlayer.setInstrument(instrument);
                        midiPlayer.previewNote(
                            midiData.notes[whichMidi],
                            midiData.durations[whichMidi],
                            midiData.volumes[whichMidi]
                        );
                    } else if (e.target.closest(".close-element-editor-popover")) {
                        // if new element not saved, drop it from the DOM
                        const whichMidi = elementEditorPopover.dataset.index;
                        if (whichMidi == midiData.onsets.length) {
                            // means it was new and unsaved
                            const midiElement = midiEditorOverlayDialog.querySelector(`.midi-editor-midi-element[data-index="${whichMidi}"]`);
                            midiElement.remove();
                        }
                        elementEditorPopover.classList.add("hidden-div");
                    } else if (e.target.closest(".midi-editor-preview-element-button")) {
                        // get original midi parameters
                        const ii = elementEditorPopover.dataset.index;
                        const previewNote = parseInt(noteInput.value);
                        const previewDuration = parseFloat(durationInput.value);
                        const previewVolume = parseFloat(volumeInput.value);
                        midiPlayer.previewNote(previewNote, previewDuration, previewVolume);
                    } else if (e.target.closest(".midi-editor-playoriginal-element-button")) {
                        const whichMidi = elementEditorPopover.dataset.index;
                        midiPlayer.previewNote(
                            midiData.notes[whichMidi],
                            midiData.durations[whichMidi],
                            midiData.volumes[whichMidi]
                        );
                    } else if (e.target.closest(".midi-editor-save-element-button")) {
                        const whichMidi = elementEditorPopover.dataset.index;
                        const newNote = parseInt(noteInput.value);
                        const newOnset = parseFloat(onsetInput.value);
                        const newDuration = parseFloat(durationInput.value);
                        const newVolume = parseFloat(volumeInput.value);

                        // get reference to the element
                        const midiElement = midiEditorOverlayDialog.querySelector(`.midi-editor-midi-element[data-index="${whichMidi}"]`);
                        // rerender and move the note
                        const oldOnset = midiData.onsets[whichMidi] ?? (parseFloat(elementEditorPopover.style.top) - topMargin) / pixelsPerSecond;
                        const onsetTimeShift = newOnset - oldOnset;
                        // shift the children (the label and the line segment) since they are positioned
                        [...midiElement.children].forEach(child => {
                            child.style.top = parseFloat(child.style.top) + pixelsPerSecond * onsetTimeShift + "px";
                        });
                        // stretch the label
                        const midiElementLabel = midiElement.querySelector(".midi-editor-midi-element-label");
                        midiElementLabel.style.height = newDuration * pixelsPerSecond + "px";
                        // shift the popover
                        elementEditorPopover.style.top = parseFloat(elementEditorPopover.style.top) + pixelsPerSecond * onsetTimeShift + "px";
                        // scroll the editor
                        midiEditorCanvasWrapper.scrollTo({
                            "top": midiEditorCanvasWrapper.scrollTop + pixelsPerSecond * onsetTimeShift,
                            "behavior": "smooth"
                        });

                        // update the label
                        const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
                        const noteName = noteNames[newNote % 12];
                        const octave = Math.floor(newNote / 12) - 1;
                        midiElementLabel.textContent = `${newNote} (${noteName}${octave})`;

                        midiElement.title = (
                            midiElementLabel.textContent
                            + `\nonset: ${newOnset.toFixed(1)} s`
                            + `\nduration: ${newDuration.toFixed(2)} s`
                            + `\nvolume: ${newVolume.toFixed(2)}`
                        );

                        // update the values
                        midiData.notes[whichMidi] = newNote;
                        midiData.onsets[whichMidi] = newOnset;
                        midiData.durations[whichMidi] = newDuration;
                        midiData.volumes[whichMidi] = newVolume;

                        // TODO: change the colour if the volume has changed
                        //       use lerpColor()


                    } else if (e.target.closest(".midi-editor-delete-element-button")) {
                        const whichMidi = elementEditorPopover.dataset.index;
                        // get reference to the element
                        const midiElement = midiEditorOverlayDialog.querySelector(`.midi-editor-midi-element[data-index="${whichMidi}"]`);
                        // remove the element
                        midiElement.remove();
                        // mark for deletion
                        midiData.deletions.add(parseInt(whichMidi));
                        // close popover
                        elementEditorPopover.classList.add("hidden-div");
                    }

                }, { "signal": midiEditorController.signal });

                midiEditorOverlayDialog.addEventListener("dblclick", async (e) => {
                    // TODO: dblclick doesn't work well on mobile so implement "long press"
                    //       see long-press-chat.md (at least doesn't work on DevTools mobile emulator)
                    if (e.target.closest(".midi-editor-element-editor-popover")) {
                        // if we're busy in the popover don't listen to dblclick events
                        e.stopPropagation();
                    } else {
                        // if there is a currently open editor popover and it is new and unsaved then drop it
                        const whichMidi = parseInt(elementEditorPopover.dataset.index);
                        if (whichMidi && whichMidi === midiData.onsets.length) {
                            // means it was new and unsaved
                            const midiElement = midiEditorOverlayDialog.querySelector(`.midi-editor-midi-element[data-index="${whichMidi}"]`);
                            if (midiElement) midiElement.remove();
                        }

                        if (e.target.closest(".midi-editor-midi-element")) {
                            const midiElement = e.target.closest(".midi-editor-midi-element");
                            // get the absolutely positioned label inside the midiElement
                            const child = midiElement.firstElementChild; // any child with a real box
                            const cs = getComputedStyle(child);

                            elementEditorPopover.style.right = cs.right;
                            elementEditorPopover.style.top = cs.top;

                            const ii = midiElement.dataset.index;
                            // assign index to dataset on editorPopover
                            elementEditorPopover.dataset.index = ii;

                            noteInput.value = midiData.notes[ii];
                            onsetInput.value = midiData.onsets[ii].toFixed(2);
                            durationInput.value = midiData.durations[ii].toFixed(2);
                            volumeInput.value = midiData.volumes[ii].toFixed(1);

                            // show the popover
                            elementEditorPopover.classList.remove("hidden-div");
                            // scroll the wrapper to show whole popover
                            const popoverRect = elementEditorPopover.getBoundingClientRect();
                            const parentRect = midiEditorCanvasWrapper.getBoundingClientRect();
                            if (popoverRect.bottom > parentRect.bottom - 10) {
                                midiEditorCanvasWrapper.scrollTo({
                                    "top": midiEditorCanvasWrapper.scrollTop + (popoverRect.bottom - parentRect.bottom + 10),
                                    "behavior": "smooth"
                                });
                            } else if (popoverRect.top < parentRect.top + 10) {
                                midiEditorCanvasWrapper.scrollTo({
                                    "top": midiEditorCanvasWrapper.scrollTop - (parentRect.top + 10 - popoverRect.top),
                                    "behavior": "smooth"
                                });
                            }

                        } else if (e.target.closest(".midi-editor-canvas-wrapper")) {
                            // create new midi element (copy the first element)
                            const midiElement = midiEditorCanvasWrapper.querySelector(".midi-editor-midi-element").cloneNode(true);
                            midiElement.dataset.index = midiData.notes.length;

                            // get the height of the cursor
                            const rect = midiEditorCanvasWrapper.getBoundingClientRect();
                            const clickHeight = e.clientY - rect.top + midiEditorCanvasWrapper.scrollTop;

                            [...midiElement.children].forEach(child => {
                                child.style.top = clickHeight + "px";
                            });

                            // set the values in the label
                            const newElementNote = 60;
                            const newElementOnset = (clickHeight - topMargin) / pixelsPerSecond;
                            const newElementDuration = 0.5;
                            const newElementVolume = 0.5;
                            const midiElementLabel = midiElement.querySelector(".midi-editor-midi-element-label");
                            midiElementLabel.style.height = newElementDuration * pixelsPerSecond + "px";
                            midiElementLabel.textContent = "60 (C4)";
                            midiElement.title = (
                                midiElementLabel.textContent
                                + `\nonset: ${newElementOnset.toFixed(1)} s`
                                + `\nduration: ${newElementDuration.toFixed(2)} s`
                                + `\nvolume: ${newElementVolume.toFixed(2)}`
                            );

                            // add the midiElement to the wrapper
                            midiEditorCanvasWrapper.appendChild(midiElement);

                            // position the element editor
                            const child = midiElement.firstElementChild; // any child with a real box
                            const cs = getComputedStyle(child);

                            elementEditorPopover.style.right = cs.right;
                            elementEditorPopover.style.top = cs.top;

                            // assign index to dataset on editorPopover
                            elementEditorPopover.dataset.index = midiData.notes.length;

                            noteInput.value = newElementNote;
                            onsetInput.value = newElementOnset.toFixed(2);
                            durationInput.value = newElementDuration.toFixed(1);
                            volumeInput.value = newElementVolume.toFixed(1);


                            // show the popover
                            elementEditorPopover.classList.remove("hidden-div");

                            // focus and highlight the note input
                            noteInput.select();

                            // scroll the wrapper to show whole popover
                            const popoverRect = elementEditorPopover.getBoundingClientRect();
                            const parentRect = midiEditorCanvasWrapper.getBoundingClientRect();
                            if (popoverRect.bottom > parentRect.bottom - 10) {
                                midiEditorCanvasWrapper.scrollTo({
                                    "top": midiEditorCanvasWrapper.scrollTop + (popoverRect.bottom - parentRect.bottom + 10),
                                    "behavior": "smooth"
                                });
                            } else if (popoverRect.top < parentRect.top + 10) {
                                midiEditorCanvasWrapper.scrollTo({
                                    "top": midiEditorCanvasWrapper.scrollTop - (parentRect.top + 10 - popoverRect.top),
                                    "behavior": "smooth"
                                });
                            }
                        }
                    }

                }, { "signal": midiEditorController.signal });

            } else if (e.target.closest(".show-envelope-button")) {

                const audioBuffer = this.wavesurfer.getDecodedData();
                const channelData = audioBuffer.getChannelData(0);
                const { envelope, frameRate } = computeAmplitudeEnvelope(channelData, audioBuffer.sampleRate, 50, 200);
                // console.log(frameRate);
                // console.log(envelope);

                const scratchCanvasDialog = parentSong.querySelector(".scratch-canvas-dialog");
                scratchCanvasDialog.querySelector(".canvas-title").textContent = `${this.getAttribute("title")} -- ENERGY ENVELOPE`;
                const canvas = scratchCanvasDialog.querySelector("canvas");
                // canvas.width = parseInt(this.querySelector(".waveform-track").style.width);
                const closeButton = scratchCanvasDialog.querySelector("button");
                scratchCanvasDialog.showModal();
                drawEnvelope(canvas, envelope, frameRate);
                closeButton.addEventListener("click", (e) => {
                    scratchCanvasDialog.close();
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
            <dialog class="record-overlay full-overlay">
                <div class="count-down-div hidden-div">
                    <div class="count-down-basetext"></div>
                    <div class="count-down-counter">&nbsp;</div>
                </div>
                <canvas class="recording-visualizer-canvas invisible-div"></canvas>
                <div class="record-stop-button-div invisible-div">
                    <button class="swm-button record-stop-button" type="button" disabled>Stop</button>
                </div>
            </dialog>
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
            recordOverlay.close();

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
                recordOverlay.showModal();

                this.addEventListener("keydown", spaceHandler);

                const recordStopButton = this.querySelector(".record-stop-button");
                const recordStopButtonDiv = this.querySelector(".record-stop-button-div");
                recordStopButtonDiv.classList.add("invisible-div");

                // start count down
                let beatsPerMeasure = parseInt(timeSignatureSelect.value);
                const countDownDiv = this.querySelector(".count-down-div");
                const countDownCounter = this.querySelector(".count-down-counter");
                countDownDiv.classList.remove("hidden-div");
                const bpm = Math.abs(Number(bpmInput.value));
                const tempo = 1000 * 60 / Math.floor(bpm);
                // get ready message
                countDownDiv.querySelector(".count-down-basetext").innerHTML = `Get ready (in ${beatsPerMeasure}) . . . <BR>`;
                countDownCounter.innerHTML = "&nbsp;";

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
                    countDownCounter.innerHTML = `${(counter - 1) % beatsPerMeasure + 1}`;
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
                        this.setTrackModified();
                    } else if (counter === beatsPerMeasure) {
                        recordStopButton.disabled = false;
                        recordStopButtonDiv.classList.remove("invisible-div");
                    }
                    if (counter - 1 > beatsPerMeasure) {
                        countDownCounter.innerHTML = `${(counter - 1) % beatsPerMeasure + 1}`;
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