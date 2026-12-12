export class Poller {
    #timer = null;
    #backoff = 1000;

    constructor({ url, interval = 3000, onNew, getCursor, setCursor }) {
        this.url = url;
        this.interval = interval;
        this.onNew = onNew;
        this.getCursor = getCursor;
        this.setCursor = setCursor;
    }

    async #tick() {
        try {
            // if using a cursor to keep track of last update
            const url = new URL(this.url, location.origin);
            const cursor = this.getCursor?.();
            if (cursor != null) url.searchParams.set("after", cursor);
            const res = await fetch(url);
            if (res.status === 304) return;
            const data = await res.json();
            this.onNew(data);
            this.setCursor?.(data);
            this.#backoff = 1000;
        } catch {
            this.#backoff = Math.min(this.#backoff * 2, 30000);
        }
    }

    start() {
        if (this.#timer) return;
        this.#tick();
        this.#timer = setInterval(() => this.#tick(), this.interval);
        document.addEventListener("visibilitychange", this.#onVis);
    }

    stop() {
        clearInterval(this.#timer);
        this.#timer = null;
        document.removeEventListener("visibilitychange", this.#onVis);
    }

    refresh() {
        this.#tick();
    }

    #onVis = () => (document.hidden ? this.stop() : this.start());
}