import { Poller } from "./poller.js";


// poller to keep song list up to date
const poller = new Poller({
    "url": "/api/get/songlist",
    "interval": 30000,
    "onNew": (data) => {
        // console.log(new Date());
        // console.log(data);
        renderSongList(data);
    }
});
poller.start();


document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
        poller.refresh();
    }
});


function renderSongList(data) {
    const songListTbody = document.getElementById("song-list-tbody");
    const userid = document.querySelector("meta[name=userid]").getAttribute("content");

    songListTbody.innerHTML = data.songList.map((song) =>
        `<tr data-song-id="${song.songId}">
            <td>
                <a href="/song?songId=${song.songId}">${song.title}</a>
            </td>
            <td>
                ${song.creator.username}
            </td>
            <td>
                ${song.modified ? new Date(song.modified).toLocaleString("en-CA", {
                    year: "numeric",
                    month: "short",
                    day: "numeric"
                 }) : ""}
            </td>
            <td>
                ${(song.creator.userid === userid) ? ` 
                    <div class="delete-confirm-div">
                         <button class="swm-button delete-song-button">Delete</button>
                         <button class="swm-button invisible-button confirm-delete-song-button">Confirm</button>
                    </div>
                ` : ""}
            </td>
            <td>
                <button class="swm-button"
                        id="fork-song-button"
                        data-songId="${song.songId}">Fork</button>
            </td>
        </tr>`
    ).join("");
}


let confirmTimeout = null;

const songListTable = document.getElementById("song-list-table");
songListTable.addEventListener("click", async (e) => {

    const songId = e.target.closest("tr")?.dataset.songId;

    if (e.target.closest(".delete-song-button")) {
        const row = e.target.closest("tr");
        row.querySelector(".delete-song-button").classList.add("invisible-button");
        row.querySelector(".confirm-delete-song-button").classList.remove("invisible-button");

        clearTimeout(confirmTimeout);
        confirmTimeout = setTimeout(() => {
            row.querySelector(".delete-song-button").classList.remove("invisible-button");
            row.querySelector(".confirm-delete-song-button").classList.add("invisible-button");
        }, 3000);

    } else if (e.target.closest(".confirm-delete-song-button")) {
        clearTimeout(confirmTimeout);

        const params = new URLSearchParams({
            songId: songId
        });

        const csrfToken = document.querySelector("meta[name=csrf-token]").getAttribute("content");

        const res = await fetch(`/api/delete/song?${params}`,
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
