const userActionPopover = document.getElementById("user-action-popover");
const userActionsWrapperDiv = document.getElementById("user-actions-wrapper-div");
const userIconWrapper = document.getElementById("user-icon-wrapper");

if (userActionPopover) {
    userIconWrapper.addEventListener("click", (e) => {
        e.stopPropagation(); // prevent triggering the document-level click handler
        userActionPopover.classList.toggle("hidden-div");
    });
    userIconWrapper.addEventListener("pointerenter", (e) => {
        if (e.pointerType === "mouse") {
            userActionPopover.classList.remove("hidden-div");
        }
    });
    userActionsWrapperDiv.addEventListener("pointerleave", (e) => {
        if (e.pointerType === "mouse") {
            userActionPopover.classList.add("hidden-div");
        }
    })

    document.addEventListener("click", (e) => {
        if (!userActionPopover.contains(e.target) && !userIconWrapper.contains(e.target)) {
            userActionPopover.classList.add("hidden-div");
        }
    });
}


// GENERAL PURPOSE FUNCTIONS

export const animateScroll = (input, target, duration = 400) => {
    const start = input.scrollLeft;
    const dist = target - start;
    const t0 = performance.now();

    function frame(now) {
        const t = Math.min((now - t0) / duration, 1);
        const ease = 1 - (1 - t) ** 3; // ease-out cubic
        input.scrollLeft = start + dist * ease;
        if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
};