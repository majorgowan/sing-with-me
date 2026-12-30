export class ProgressBar {
    constructor(transport, container, orientation, tAxis, marginPixels, pixelsPerSecond, updateFreqMS, controller) {
        this.element = container.querySelector(".progress-bar");
        this.container = container;
        this.orientation = orientation;
        this.transport = transport;
        this.tAxis = tAxis;
        this.marginPixels = marginPixels;
        this.pixelsPerSecond = pixelsPerSecond;
        this.reset();

        const cs = getComputedStyle(this.container);
        this.padding = {
            "top": parseFloat(cs.paddingTop),
            "bottom": parseFloat(cs.paddingBottom),
            "left": parseFloat(cs.paddingLeft),
            "right": parseFloat(cs.paddingRight),
        };

        // for aborting autoscroll if user intervenes:
        this.scrollTimeout = null;
        this.container.addEventListener("wheel", () => {
            this.autoScroll = false;
        }, { "signal": controller?.signal });
        // resume autoscroll after 2 seconds of not wheeling
        this.container.addEventListener("wheel", () => {
            clearTimeout(this.scrollTimeout);
            this.scrollTimeout = setTimeout(() => { this.autoScroll = true; }, 2000);
        }, { "signal": controller?.signal });

        // for updating progress bar
        this.updateInterval = null;
        let wasStarted = false;
        this.updateInterval = setInterval(() => {
            if (this.transport.state === "started") {
                wasStarted = true;
            }
            const playbackTime = this.transport.seconds;
            this.update(playbackTime);
            if (this.autoScroll && this.transport.state === "started") this.scroll();
            if (wasStarted && this.transport.state === "stopped") {
                clearInterval(this.updateInterval);
                this.stop();
                this.hide();
            }
        }, updateFreqMS);
    }

    reset() {
        clearInterval(this.updateInterval);
        this.autoScroll = true;
        if (this.orientation === "vertical") {
            this.element.style.height = 0;
        } else {
            this.element.style.width = 0;
        }
    }

    show() {
        this.element.classList.remove("hidden-div");
    }

    hide() {
        this.element.classList.add("hidden-div");
    }

    update(t) {
        if (this.orientation === "vertical") {
            const w = this.container.clientWidth;
            this.element.style.top = this.marginPixels + "px";
            this.element.style.left = this.tAxis + "px";
            this.element.style.width = w - this.tAxis + "px";
            this.element.style.height = this.pixelsPerSecond * t + "px";
        } else {
            const h = this.container.clientHeight;
            this.element.style.left = this.marginPixels + "px";
            this.element.style.top = this.tAxis + this.padding.top + "px";
            this.element.style.height = h - this.padding.top - this.tAxis + "px";
            this.element.style.width = this.pixelsPerSecond * t + "px";
        }
    }

    stop() {
        clearInterval(this.scrollTimeout);
    }

    scroll() {
        if (this.orientation === "vertical") {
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
        } else {
            const clientWidth = this.container.clientWidth;  // visible height of wrapper
            const containerWidth = parseFloat(this.container.style.width); // full height of wrapper
            const pbWidth = parseFloat(this.element.style.width);  // height of progress bar
            if ((pbWidth + this.marginPixels > 0.5 * clientWidth)
                && (containerWidth - pbWidth - this.marginPixels > 0.5 * clientWidth)
                && !(pbWidth + this.marginPixels - this.container.scrollLeft
                    < 0.5 * clientWidth)
            ) {
                this.container.scrollLeft = pbWidth + this.marginPixels - 0.5 * clientWidth;
            }
        }
    }

}