// import Tone.js library
import * as Tone from "https://esm.sh/tone@15.5.54";

export class AudioPlayer {
    constructor(buffer) {
        this.ctx = Tone.getContext().rawContext;
        this.buffer = buffer;
        this.offset = 0;       // seconds into the buffer
        this.startTime = 0;    // ctx.currentTime when playback (re)started
        this.source = null;
        this.playing = false;

        // gain for volume control (connect destination to the gain here, and gain to signal ot play time)
        this.gain = this.ctx.createGain();
        this.gain.gain.value = 1; // 0 = silent, 1 = full volume
        this.gain.connect(this.ctx.destination);

        this._onStart = (time, offset) => {
            // TODO: gate this with an active flag so track can be turned on and off
            this.offset = offset;
            this.play(time);
        };
        this._onStop = (time) => {
            this.pause();
            this.seek(0);
        };
        this._onPause = (time) => {
            this.pause();
        };

        const transport = Tone.getTransport();
        transport.on("start", this._onStart);
        transport.on("stop", this._onStop);
        transport.on("pause", this._onPause);
    }

    dispose() {
        // remember to call when destroying the track
        const transport = Tone.getTransport();
        transport.off("start", this._onStart);
        transport.off("stop", this._onStop);
        transport.off("pause", this._onPause);
        this.source?.stop();
        this.source = null;
    }

    setBuffer(buffer) {
        this.buffer = buffer;
    }

    setVolume(v, duration = 0.05) {
        const now = this.ctx.currentTime;
        this.gain.gain.cancelScheduledValues(now);
        this.gain.gain.setValueAtTime(this.gain.gain.value, now);
        this.gain.gain.linearRampToValueAtTime(v, now + duration);
    }

    getTime() {
        if (!this.playing) return this.offset;
        return this.offset + (this.ctx.currentTime - this.startTime);
    }

    isStopped() {
        return !this.playing;
    }

    play(when) {
        if (this.playing) return;

        const t = when ?? this.ctx.currentTime + 0.05;

        this.source = this.ctx.createBufferSource();
        this.source.buffer = this.buffer;

        this.source.connect(this.gain); // ← instead of ctx.destination

        // listen for end of stream
        this.source.onended = () => {
            this.playing = false;
            this.offset = this.buffer.duration;
        };

        this.source.start(t, this.offset);
        this.startTime = this.ctx.currentTime;
        this.playing = true;
    }

    pause() {
        if (!this.playing) return;
        this.offset = this.getTime();
        this.source.onended = () => {}; // prevent stale callback
        this.source.stop();
        this.playing = false;
    }

    seek(t) {
        const wasPlaying = this.playing;
        if (wasPlaying) this.pause();
        this.offset = Math.max(0, Math.min(t, this.buffer.duration));
        if (wasPlaying) this.play();
    }

    state() {
        return this.playing ? "started" : "stopped";
    }
}