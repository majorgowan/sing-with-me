document.addEventListener("DOMContentLoaded", () => {
    console.log("DOM Content Loaded!");

    const profileAboutTextarea = document.getElementById("profile-about-textarea");
    const updateAboutButton = document.getElementById("update-about-button");
    if (updateAboutButton) {
        updateAboutButton.addEventListener("click", async (e) => {
            e.preventDefault();
            const about = profileAboutTextarea.value;
            const userId = updateAboutButton.dataset.userId;
            const csrfToken = document.querySelector("meta[name=csrf-token]").getAttribute("content");

            const result = await fetch("/updateprofile",
                {
                    "method": "POST",
                    "headers": {
                        "Content-Type": "application/json",
                        "X-CSRF-Token": csrfToken,
                    },
                    "body": JSON.stringify({
                        "about": about,
                        "userId": userId
                    })
                }
            );

            if (result.ok) {
                updateAboutButton.disabled = true;
            }

            console.log(result);
        });

        profileAboutTextarea.addEventListener("input", async (e) => {
            e.preventDefault();
            updateAboutButton.disabled = false;
        });
    }

});