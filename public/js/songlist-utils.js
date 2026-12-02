window.addEventListener("pageshow", (e) => {
    // make sure we have the up-to-date song list
    if (e.persisted) {
        console.log("refreshing to get song list");
        location.reload();
    }
});

document.addEventListener("DOMContentLoaded", () => {
    console.log("DOM Content Loaded!");

    let confirmTimeout = null;

    const songListTable = document.getElementById("song-list-table");
    songListTable.addEventListener("click", async (e) => {

        const songId = e.target.closest("tr")?.dataset.songId;

        if (e.target.closest(".delete-song-button")) {
            const row = e.target.closest("tr");
            row.querySelector(".delete-song-button").classList.add("hidden-button");
            row.querySelector(".confirm-delete-song-button").classList.remove("hidden-button");

            clearTimeout(confirmTimeout);
            confirmTimeout = setTimeout(() => {
                row.querySelector(".delete-song-button").classList.remove("hidden-button");
                row.querySelector(".confirm-delete-song-button").classList.add("hidden-button");
            }, 3000);

        } else if (e.target.closest(".confirm-delete-song-button")) {
            clearTimeout(confirmTimeout);

            const params = new URLSearchParams({
                songId: songId
            });

            const csrfToken = document.querySelector("meta[name=csrf-token]").getAttribute("content");

            const res = await fetch(`/deletesong?${params}`,
                {
                    "method": "DELETE",
                    "headers": {
                        "X-CSRF-Token": csrfToken,
                    }
                }
            );
            const result = await res.json();
            console.log(result);

            if (res.ok) {
                const row = document.querySelector(`[data-song-id="${result.deletedSongId}"]`)?.closest("tr");
                row?.remove();
            } else {
                const { error } = result;
                alert(error);
            }

        }
    });
});