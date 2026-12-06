const profileAboutTextarea = document.getElementById("profile-about-textarea");
const updateAboutButton = document.getElementById("update-about-button");
const userAvatarImg = document.getElementById("user-avatar-img");

if (updateAboutButton) {
    updateAboutButton.addEventListener("click", async (e) => {
        e.preventDefault();
        const about = profileAboutTextarea.value;
        const userid = document.querySelector('meta[name="userid"]').content;
        const csrfToken = document.querySelector("meta[name=csrf-token]").getAttribute("content");

        const result = await fetch("/api/update/profile",
            {
                "method": "POST",
                "headers": {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": csrfToken,
                },
                "body": JSON.stringify({
                    "about": about,
                    "userid": userid
                })
            }
        );

        if (result.ok) {
            updateAboutButton.disabled = true;
        }

        console.log(await result.json());
    });

    profileAboutTextarea.addEventListener("input", (e) => {
        e.preventDefault();
        updateAboutButton.disabled = false;
    });

    const profileAvatarPicker = document.getElementById("profile-avatar-picker");
    if (profileAvatarPicker) {
        userAvatarImg.addEventListener("click", (e) => {
            e.preventDefault();
            profileAvatarPicker.classList.toggle("hidden-div");
        })

        profileAvatarPicker.addEventListener("click", async (e) => {
            const btn = e.target.closest("button[data-avatar]");
            if (!btn) return;
            console.log(btn);
            profileAvatarPicker.classList.add("hidden-div");


            // TODO: compose POST request as above to update the "avatar" attribute
            const csrfToken = document.querySelector("meta[name=csrf-token]").getAttribute("content");
            const userid = document.querySelector("meta[name=userid]").getAttribute("content");
            const avatar = btn.dataset.avatar;

            const result = await fetch("/api/update/profile",
                {
                    "method": "POST",
                    "headers": {
                        "Content-Type": "application/json",
                        "X-CSRF-Token": csrfToken,
                    },
                    "body": JSON.stringify({
                        "avatar": avatar,
                        "userid": userid
                    })
                }
            );

            if (result.ok) {
                userAvatarImg.src = `/images/avatars/${avatar}`;
            }
        });
    }
}
