export class ProgressBar {
    constructor(player, container, marginPixels, pixelsPerSecond, updateFreqMS, controller) {
        this.element = container.querySelector(".progress-bar");
        this.container = container;
        this.player = player;
        this.marginPixels = marginPixels;
        this.pixelsPerSecond = pixelsPerSecond;
        this.reset();

        // for aborting autoscroll if user intervenes:
        this.scrollTimeout = null;
        this.container.addEventListener("wheel", () => {
            this.autoScroll = false;
        }, { "signal": controller.signal });
        // resume autoscroll after 2 seconds of not wheeling
        this.container.addEventListener("wheel", () => {
            clearTimeout(this.scrollTimeout);
            this.scrollTimeout = setTimeout(() => { this.autoScroll = true; }, 2000);
        }, { "signal": controller.signal });

        // for updating progress bar
        this.updateInterval = null;
        this.updateInterval = setInterval(() => {
            const playbackTime = player.getTime();
            this.update(playbackTime);
            if (this.autoScroll) this.scroll();
            if (this.player.isStopped()) {
                clearInterval(this.updateInterval);
                console.log("progress bar: player finished");
                this.stop();
                this.hide();
            }
        }, updateFreqMS);
    }

    reset() {
        clearInterval(this.updateInterval);
        this.autoScroll = true;
        this.element.style.height = 0;
    }

    show() {
        this.element.classList.remove("hidden-div");
    }

    hide() {
        this.element.classList.add("hidden-div");
    }

    update(t) {
        this.element.style.height = this.pixelsPerSecond * t + "px";
    }

    stop() {
        clearInterval(this.scrollTimeout);
    }

    scroll() {
        const clientHeight = this.container.clientHeight;  // visible height of wrapper
        const containerHeight = parseFloat(this.container.style.height); // full height of wrapper
        const pbHeight = parseFloat(this.element.style.height);  // height of progress bar
        if ((pbHeight + this.marginPixels > 0.5 * clientHeight)
            && (containerHeight - pbHeight - this.marginPixels > 0.5 * clientHeight)
            && !(pbHeight + this.marginPixels - this.container.scrollTop
                 < 0.5 * clientHeight)
        ) {
            this.container.scrollTop = pbHeight + this.marginPixels - 0.5 * clientHeight;
        }
    }

}