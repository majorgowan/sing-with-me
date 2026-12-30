import * as Tone from "https://esm.sh/tone@15.5.54";
import {AudioPlayer} from "../audio-player.js";
import {ProgressBar} from "../progress-bar.js";


class SongTrackCanvas extends HTMLElement {

    connectedCallback() {
        this.tAxisY = parseFloat(this.getAttribute("t-axis-y"));
        this.marginPixels = parseFloat(this.getAttribute("margin-pixels"));
        this.barWidthInPixels = parseInt(this.getAttribute("bar-width-in-pixels"));
        this.trackHeightInPixels = parseInt(this.getAttribute("track-height-in-pixels"));
        this.barsPerSecond = parseFloat(this.getAttribute("bars-per-second"));
        this.pixelsPerSecond = this.barWidthInPixels * this.barsPerSecond;

        this.peaksData = {};

        // assign these in render() and #updateTimeLine
        this.ctx = null;
        this.canvas = null;
        this.container = null;

        this.counter = 0;

        this.totalTime = 5;

        // TODO: attach to a ProgressBar object
        //       but first change ProgressBar class to update based on Tone.transport instead of an AudioPlayer
        this.progressBar = null;
        this.transport = Tone.getTransport();

        this.render();
    }

    #refreshTimeLine() {
        // initialize canvas width to fill container (necessary in case container has resized since first render)
        // canvas.style.width = "100%";
        const canvas = this.canvas;
        const container = this.container;

        canvas.style.height = container.clientHeight + "px";

        const cssWidth = this.totalTime * this.pixelsPerSecond + 2 * this.marginPixels;

        container.style.width = cssWidth + "px";
        const rect = canvas.getBoundingClientRect();

        const width = cssWidth
        const height = rect.height;

        if (!this.ctx) {
            this.ctx = canvas.getContext("2d");
            this.ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        const ctx = this.ctx;

        // scale canvas units to screen pixels
        const dpr = window.devicePixelRatio || 1;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        canvas.style.width = width + "px";    // ← add these
        // canvas.style.height = height + "px";  // ← add these
        ctx.scale(dpr, dpr);
        ctx.translate(this.marginPixels, this.tAxisY);

        // draw time axis
        ctx.beginPath();
        ctx.strokeStyle = "darkblue";
        ctx.lineWidth = 1;
        ctx.moveTo(0, 0);
        ctx.lineTo(this.totalTime * this.pixelsPerSecond + 10, 0);
        ctx.stroke();
        // and ticks and labels
        const lineStep = 1;
        for (let ii = 0; ii <= Math.floor(this.totalTime / lineStep); ii++) {
            ctx.beginPath();
            ctx.lineWidth = 1;
            ctx.strokeStyle = "darkslategrey";
            ctx.setLineDash([2, 5]);
            ctx.moveTo( ii * lineStep * this.pixelsPerSecond, 0);
            ctx.lineTo(ii * lineStep * this.pixelsPerSecond, height);
            ctx.stroke();
            ctx.setLineDash([]);
            if (ii % Math.floor(5 / lineStep) === 0) {
                // tickmark
                ctx.beginPath();
                ctx.strokeStyle = "darkblue";
                ctx.lineWidth = 2;
                ctx.moveTo( ii * lineStep * this.pixelsPerSecond, 0);
                ctx.lineTo( ii * lineStep * this.pixelsPerSecond, 0);
                ctx.stroke();
                // tick labels
                ctx.font = "14px system-ui, sans-serif";       // CSS font shorthand (size + family required)
                ctx.fillStyle = "darkblue";        // for fillText
                // ctx.strokeStyle = "darkblue";   // for strokeText
                ctx.lineWidth = 1;                 // for strokeText
                ctx.textAlign = "center";          // "left" | "center" | "right" | "start" | "end"
                ctx.textBaseline = "bottom";
                ctx.fillText(ii * lineStep, ii * lineStep * this.pixelsPerSecond, -4);
                ctx.strokeText(ii * lineStep, ii * lineStep * this.pixelsPerSecond, -4);
            }
        }
    }

    async #drawTracks(colour="darkgreen") {
        const ctx = this.ctx;

        for (const peaksDatum of Object.values(this.peaksData)) {

            const maxBarHeight = 0.8 * this.trackHeightInPixels;

            const { peaks, maxAmp, drawPosition } = peaksDatum;

            const baseline = (drawPosition + 0.5) * this.trackHeightInPixels;

            const nBars = peaks.length;

            ctx.fillStyle = colour;
            for (let ii = 0; ii < nBars; ii++) {
                const barLength = peaks[ii] * maxBarHeight / maxAmp;
                ctx.fillRect(ii * this.barWidthInPixels, baseline - barLength / 2, this.barWidthInPixels * 0.8, barLength);
            }

        }
    }

    async addTrack(songTrack) {
        // expand the container height to hold the new track
        this.container.style.height = parseFloat(this.container.style.height) + this.trackHeightInPixels + "px";

        const drawPosition = this.counter++;

        // get audio data from the blob
        const channelData = songTrack.audioBuffer.getChannelData(0);
        const sampleRate = songTrack.audioBuffer.sampleRate;

        // compute peaks data for the track
        const nBars = Math.floor(channelData.length / sampleRate * this.barsPerSecond);

        const step = Math.floor(channelData.length / nBars);
        let maxAmp = 0;
        const peaks = Array.from({ length: nBars }, (_, ii) => {
            let sum = 0;
            for (let jj = 0; jj < step; jj++) {
                sum += Math.abs(channelData[ii * step + jj])
            }
            maxAmp = Math.max(maxAmp, sum / step);
            return sum / step;
        });

        const trackId = songTrack.getAttribute("trackId");
        const trackTime = channelData.length / sampleRate;

        this.peaksData[trackId] = {
            "drawPosition": drawPosition,
            "peaks": peaks,
            "maxAmp": maxAmp,
            "trackTime": trackTime
        }
        this.totalTime = Math.max(this.totalTime, trackTime)
        console.log("total time", this.totalTime);
    }

    async render() {
        this.innerHTML = `
                <div class="waveform-canvas-wrapper">
                    <canvas class="waveform-canvas"></canvas>
                    <div class="progress-bar horizontal-progress-bar hidden-div"></div>
                </div>
            `;

        this.container = this.querySelector(".waveform-canvas-wrapper");
        this.canvas = this.querySelector("canvas");

        const songDiv = this.closest("song-div");
        // await all tracks being loaded
        await Promise.all([...songDiv.tracks].map(track => track.ready));

        // set height of container without tracks
        const cs = getComputedStyle(this.container);
        const vPadding = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
        this.container.style.height = this.tAxisY + vPadding + "px";

        [...songDiv.tracks].forEach(track => {
            console.log(track.getAttribute("title"));
            this.addTrack(track);
        });

        // (re)draw the axes
        this.#refreshTimeLine();
        // (re)draw tracks
        await this.#drawTracks();

        // set Progress Bar
        this.progressBar = new ProgressBar(
            this.transport, this.container, "horizontal",
            this.tAxisY, this.marginPixels,
            this.pixelsPerSecond, 100
        );
        this.progressBar.show();

        // schedule player to stop at totalTime (TODO: THIS IS NOT THE PLACE!!!!)
        this.transport.schedule(() => this.transport.stop(), this.totalTime);
    };

    removeTrack(songTrack) {

    }

}

customElements.define("song-track-canvas", SongTrackCanvas);
