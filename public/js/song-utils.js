const letsGoButton = document.getElementById("lets-go-button");
const userSeenInstructions = document.querySelector('meta[name="userseeninstructions"]').content ?? false;

if (letsGoButton && !userSeenInstructions) {
    const welcomeOverlay = document.getElementById("welcome-overlay");
    welcomeOverlay.classList.remove("hidden-div");

    const dismissOverlay = async () => {
        welcomeOverlay.classList.add("fading-div");
        welcomeOverlay.addEventListener("transitionend", () => {
            welcomeOverlay.classList.add("hidden-div");
        }, {once: true});

        // tell server to set hasSeenInstructions
        const csrfToken = document.querySelector("meta[name=csrf-token]").getAttribute("content");
        const userid = document.querySelector("meta[name=userid]").getAttribute("content");
        const result = await fetch("/api/update/profile",
            {
                "method": "POST",
                "headers": {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrfToken,
                },
                "body": JSON.stringify({
                    "seenInstructions": true,
                    "userid": userid
                })
            }
        );

        if (result.ok) {
            console.log("Successfully updated.  You'll never see that again!!");
        }
    };

    letsGoButton.addEventListener("click", (e) => {
        e.preventDefault();
        dismissOverlay();
    });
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

// protect against navigating away from unsaved song:
const songDiv = document.querySelector("song-div");
if (songDiv) {
    function onBeforeUnload(e) {
        if (!songDiv.dirty) return; // let the page unload normally
        e.preventDefault();
        e.returnValue = ''; // required by some browsers, message is ignored
    }

    window.addEventListener("beforeunload", onBeforeUnload);
}