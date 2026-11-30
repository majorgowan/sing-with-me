document.addEventListener("DOMContentLoaded", () => {
    const userActionPopover = document.getElementById("user-action-popover");
    const userActionsWrapperDiv = document.getElementById("user-actions-wrapper-div");
    const userIconWrapper = document.getElementById("user-icon-wrapper");

    if (userActionPopover) {
        userIconWrapper.addEventListener("click", (e) => {
            e.stopPropagation(); // prevent triggering the document-level click handler
            userActionPopover.classList.toggle("hidden-div");
        });
        userIconWrapper.addEventListener("pointerenter", (e) => {
            userActionPopover.classList.remove("hidden-div");
        });
        userActionsWrapperDiv.addEventListener("pointerleave", (e) => {
            userActionPopover.classList.add("hidden-div");
        })

        document.addEventListener("click", (e) => {
            if (!userActionPopover.contains(e.target) && !userIconWrapper.contains(e.target)) {
                userActionPopover.classList.add("hidden-div");
            }
        });
    }
});