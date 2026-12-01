window.addEventListener("pageshow", (e) => {
    // make sure we have the up-to-date song list
    if (e.persisted) {
        console.log("refreshing to get updated state");
        location.reload();
    }
});
    document.addEventListener("DOMContentLoaded", () => {
        console.log("DOM Content Loaded!");

        const letsGoButton = document.getElementById("lets-go-button");
        if (letsGoButton) {
            const welcomeOverlay = document.getElementById("welcome-overlay");
            let keyHandler = null;

            const dismissOverlay = () => {
                welcomeOverlay.classList.add("fading-div");
                welcomeOverlay.addEventListener("transitionend", () => {
                    welcomeOverlay.classList.add("hidden-div");
                }, { once: true });
                document.removeEventListener("keydown", keyHandler);
                console.log("let's friggin' go!!");
            };

            keyHandler = (e) => {
                e.preventDefault();
                if (e.code === "Space" || e.code === "Enter") {
                    dismissOverlay();
                }
            };

            letsGoButton.addEventListener("click", (e) => {
                e.preventDefault();
                dismissOverlay();
            });

            document.addEventListener("keydown", keyHandler);
        }

        // synchronize timeline and song body scrolls
        const wholeSongDiv = document.querySelector('#whole-song-div');
        const timeline = document.querySelector('.timeline');
        function syncTimelineWidth() {
            timeline.style.width = wholeSongDiv.scrollWidth + 'px';
        }

        wholeSongDiv.addEventListener("scroll", () => {
            // timeline.scrollLeft = wholeSongDiv.scrollLeft;
            timeline.style.transform = `translateX(${-wholeSongDiv.scrollLeft}px)`;
        });
        // on window resize, sync the timeline width
        window.addEventListener("resize", syncTimelineWidth);

    });