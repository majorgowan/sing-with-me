export class AudioPlayer {
    constructor(ctx, buffer) {
        this.ctx = ctx;
        this.buffer = buffer;
        this.offset = 0;       // seconds into the buffer
        this.startTime = 0;    // ctx.currentTime when playback (re)started
        this.source = null;
        this.playing = false;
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
        this.source.connect(this.ctx.destination);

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