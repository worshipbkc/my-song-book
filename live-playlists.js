const LIVE_PLAYLIST_MAX_SONGS = 200;
const LIVE_PLAYLIST_HEARTBEAT_INTERVAL_MS = 45000;
const LIVE_PLAYLIST_EDITOR_STALE_MS = 120000;

let livePlaylistRooms = [];
let livePlaylistListUnsubscribe = null;
let livePlaylistRoomUnsubscribe = null;
let livePlaylistHeartbeatInterval = null;
let livePlaylistPresenceInterval = null;
let livePlaylistHeartbeatRoomId = null;
let livePlaylistCurrentRoomId = null;
let livePlaylistCurrentRoom = null;
let livePlaylistLoading = false;
let livePlaylistLoadError = false;
let livePlaylistCreateOpen = false;
let livePlaylistCreateName = '';
let livePlaylistCreateSongIds = [];
let livePlaylistCreateSearchQuery = '';
let livePlaylistSongSearchQuery = '';
let livePlaylistHeartbeatWarningShown = false;
let livePlaylistSwipeStart = null;
let livePlaylistViewerActive = false;
let livePlaylistOpenViewerOnJoin = false;
let livePlaylistPreviousFilteredSongs = null;
let livePlaylistPreviousFullscreenIndex = null;
let livePlaylistSourceToolsOpen = false;
let livePlaylistMoreActionsOpen = false;
let liveSongImageTransitionSequence = 0;
let liveSongImageTransitionTimer = null;

function normalizeLivePlaylistRoom(id, data) {
    if (!data || data.active !== true || typeof data.name !== 'string' || !Array.isArray(data.songIds)) {
        return null;
    }

    const name = data.name.trim();
    if (!name || name.length > 80) return null;

    const songIds = Array.from(new Set(
        data.songIds.filter(songId => typeof songId === 'string' && songId.length > 0 && songId.length <= 128)
    )).slice(0, LIVE_PLAYLIST_MAX_SONGS);
    const currentSongId = songIds.includes(data.currentSongId) ? data.currentSongId : (songIds[0] || null);

    return {
        id,
        name,
        songIds,
        currentSongId,
        editorHeartbeatAt: data.editorHeartbeatAt || null,
        createdAt: data.createdAt || null,
        active: true
    };
}

function isLivePlaylistEditorOnline(heartbeat, now = Date.now()) {
    if (!heartbeat || typeof heartbeat.toMillis !== 'function') return false;
    const timestamp = heartbeat.toMillis();
    return Number.isFinite(timestamp) &&
        timestamp <= now + 60000 &&
        now - timestamp <= LIVE_PLAYLIST_EDITOR_STALE_MS;
}

function buildLivePlaylistQueueUpdate(room, action, songId) {
    if (!room || !Array.isArray(room.songIds)) return null;

    const songIds = [...room.songIds];
    let currentSongId = room.currentSongId;
    if (action === 'next' || action === 'previous') {
        if (songIds.length < 2) return null;
        const currentIndex = Math.max(0, songIds.indexOf(currentSongId));
        const offset = action === 'next' ? 1 : -1;
        const nextIndex = (currentIndex + offset + songIds.length) % songIds.length;
        return { songIds, currentSongId: songIds[nextIndex] };
    }

    if (typeof songId !== 'string') return null;
    const index = songIds.indexOf(songId);

    if (action === 'add') {
        if (index !== -1 || songIds.length >= LIVE_PLAYLIST_MAX_SONGS) return null;
        songIds.push(songId);
        if (!currentSongId) currentSongId = songId;
    } else if (action === 'remove') {
        if (index === -1) return null;
        songIds.splice(index, 1);
        if (currentSongId === songId) {
            currentSongId = songIds[Math.min(index, songIds.length - 1)] || null;
        }
    } else if (action === 'select') {
        if (index === -1) return null;
        currentSongId = songId;
    } else if (action === 'up' || action === 'down') {
        const destination = index + (action === 'up' ? -1 : 1);
        if (index === -1 || destination < 0 || destination >= songIds.length) return null;
        [songIds[index], songIds[destination]] = [songIds[destination], songIds[index]];
    } else {
        return null;
    }

    return { songIds, currentSongId };
}

function getLivePlaylistImportSongIds(sourceSongIds, songs) {
    if (!Array.isArray(sourceSongIds) || !Array.isArray(songs)) return [];
    const availableSongIds = new Set(
        songs.filter(song => song && typeof song.id === 'string').map(song => song.id)
    );
    return Array.from(new Set(
        sourceSongIds.filter(songId =>
            typeof songId === 'string' &&
            songId.length > 0 &&
            songId.length <= 128 &&
            availableSongIds.has(songId)
        )
    ));
}

function getLivePlaylistSong(songId) {
    if (!Array.isArray(songsList)) return null;
    return songsList.find(song => song && song.id === songId) || null;
}

function getLivePlaylistSourceNames() {
    if (typeof playlists === 'undefined' || !playlists || typeof playlists !== 'object') return [];
    return Object.keys(playlists).filter(name => name !== 'Favorite' && Array.isArray(playlists[name]));
}

function isLivePlaylistSourcesReady() {
    const playlistsReady = typeof playlistDataReady === 'undefined' || playlistDataReady;
    const songsReady = typeof isDataLoaded === 'undefined' || isDataLoaded;
    return playlistsReady && songsReady;
}

function getLivePlaylistSourceOptions() {
    const names = getLivePlaylistSourceNames();
    let placeholder = 'ជ្រើសរើស Playlist...';
    if (!isLivePlaylistSourcesReady()) placeholder = 'កំពុងទាញយកទិន្នន័យ Playlist និងបទចម្រៀង...';
    else if (names.length === 0) placeholder = 'មិនទាន់មាន Playlist ផ្ទាល់ខ្លួនទេ';

    return `<option value="">${escapeHtml(placeholder)}</option>` +
        names.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
}

function resetLivePlaylistCreateDraft() {
    livePlaylistCreateName = '';
    livePlaylistCreateSongIds = [];
    livePlaylistCreateSearchQuery = '';
}

function refreshLivePlaylistSourceData(changedSongIds = null, changedImageSongIds = []) {
    const view = document.getElementById('viewLivePlaylists');
    if (!view || !view.classList.contains('active')) return;
    if (livePlaylistOpenViewerOnJoin && livePlaylistCurrentRoom) {
        if (openLivePlaylistFullscreen(livePlaylistCurrentRoom)) {
            livePlaylistOpenViewerOnJoin = false;
        }
        return;
    }
    if (livePlaylistViewerActive && livePlaylistCurrentRoom) {
        const currentSongId = livePlaylistCurrentRoom.currentSongId;
        if (changedSongIds === null || changedSongIds.includes(currentSongId)) {
            syncLivePlaylistFullscreen(livePlaylistCurrentRoom, livePlaylistCurrentRoom, true);
        } else if (changedImageSongIds.includes(currentSongId)) {
            syncLivePlaylistFullscreen(livePlaylistCurrentRoom, livePlaylistCurrentRoom, true, false);
        }
        return;
    }
    if (livePlaylistCurrentRoom) {
        if (changedSongIds === null) {
            renderLivePlaylistRoom(livePlaylistCurrentRoom);
            return;
        }
        const currentSongId = livePlaylistCurrentRoom.currentSongId;
        if (changedImageSongIds.includes(currentSongId)) {
            updateLivePlaylistRoomInPlace(livePlaylistCurrentRoom);
            return;
        }
        if (changedSongIds.some(songId => livePlaylistCurrentRoom.songIds.includes(songId))) {
            renderLivePlaylistRoom(livePlaylistCurrentRoom);
        }
    } else if (changedSongIds === null || changedSongIds.length > 0) {
        renderLivePlaylistList();
    }
}

function getLivePlaylistRoomCollection() {
    return db.collection('public_settings')
        .doc('live_playlists')
        .collection('rooms');
}

function renderLivePlaylistsView() {
    const view = document.getElementById('viewLivePlaylists');
    if (!view || !view.classList.contains('active')) return;

    const createButton = document.getElementById('createLivePlaylistButton');
    if (createButton) {
        createButton.hidden = !isLivePlaylistEditor() || Boolean(livePlaylistCurrentRoomId);
    }

    if (!livePlaylistListUnsubscribe) subscribeToLivePlaylistRooms();
    if (livePlaylistCurrentRoomId && !livePlaylistRoomUnsubscribe) {
        subscribeToLivePlaylistRoom(livePlaylistCurrentRoomId);
    }

    if (livePlaylistCurrentRoomId) {
        if (livePlaylistCurrentRoom) renderLivePlaylistRoom(livePlaylistCurrentRoom);
        else renderLivePlaylistRoomLoading();
    } else {
        renderLivePlaylistList();
    }
}

function isLivePlaylistEditor() {
    return typeof isEditor !== 'undefined' && isEditor === true;
}

function subscribeToLivePlaylistRooms() {
    livePlaylistLoading = true;
    livePlaylistLoadError = false;
    renderLivePlaylistList();

    livePlaylistListUnsubscribe = getLivePlaylistRoomCollection()
        .where('active', '==', true)
        .onSnapshot(snapshot => {
            const rooms = [];
            snapshot.forEach(doc => {
                const room = normalizeLivePlaylistRoom(doc.id, doc.data());
                if (room) rooms.push(room);
            });
            rooms.sort((a, b) => getLivePlaylistTimestamp(b.createdAt) - getLivePlaylistTimestamp(a.createdAt));
            livePlaylistRooms = rooms;
            livePlaylistLoading = false;
            livePlaylistLoadError = false;
            renderLivePlaylistList();
        }, error => {
            console.error('Could not load Live Playlists:', error);
            livePlaylistLoading = false;
            livePlaylistLoadError = true;
            renderLivePlaylistList();
        });
}

function getLivePlaylistTimestamp(value) {
    if (value && typeof value.toMillis === 'function') return value.toMillis();
    if (value instanceof Date) return value.getTime();
    return 0;
}

function renderLivePlaylistList() {
    if (livePlaylistCurrentRoomId) return;
    const content = document.getElementById('livePlaylistsContent');
    if (!content) return;

    const title = document.getElementById('livePlaylistPageTitle');
    if (title) title.textContent = 'Live Playlist';
    const createButton = document.getElementById('createLivePlaylistButton');
    if (createButton) createButton.hidden = !isLivePlaylistEditor();

    const createForm = livePlaylistCreateOpen && isLivePlaylistEditor()
        ? `<div class="live-playlist-create-form">
            <form class="live-create-name-form" data-live-create-form>
                <label for="livePlaylistNameInput">ឈ្មោះ Live Playlist</label>
                <input id="livePlaylistNameInput" name="roomName" type="text" maxlength="80" required autocomplete="off" placeholder="បញ្ចូលឈ្មោះ Live Playlist" value="${escapeHtml(livePlaylistCreateName)}" data-live-create-name>
                <div class="live-form-actions">
                    <button class="live-action-button" type="button" data-live-action="cancel-create">បោះបង់</button>
                    <button class="live-action-button primary" type="submit"><i class="fa-solid fa-plus" aria-hidden="true"></i> បង្កើត Live</button>
                </div>
            </form>
            <section class="live-create-song-tools" aria-labelledby="liveCreateSongsTitle">
                <h3 id="liveCreateSongsTitle">បន្ថែមចម្រៀង ឬ Playlist</h3>
                <div class="live-playlist-import">
                    <label class="live-song-search-label" for="liveCreateExistingPlaylistSelect">បន្ថែមបទពី Playlist ដែលមានស្រាប់</label>
                    <select id="liveCreateExistingPlaylistSelect" class="live-playlist-source-select" ${!isLivePlaylistSourcesReady() || getLivePlaylistSourceNames().length === 0 ? 'disabled' : ''}>
                        ${getLivePlaylistSourceOptions()}
                    </select>
                    <button class="live-action-button" type="button" data-live-action="create-import-playlist" ${!isLivePlaylistSourcesReady() || getLivePlaylistSourceNames().length === 0 ? 'disabled' : ''}>
                        <i class="fa-solid fa-plus" aria-hidden="true"></i> បន្ថែម Playlist
                    </button>
                </div>
                <div class="live-room-song-search">
                    <h4>ឬស្វែងរកបទដើម្បីបន្ថែម</h4>
                    <input class="live-song-search-input" id="livePlaylistCreateSongSearch" type="search" data-live-create-song-search autocomplete="off" placeholder="ស្វែងរកបទ" value="${escapeHtml(livePlaylistCreateSearchQuery)}" ${typeof isDataLoaded !== 'undefined' && !isDataLoaded ? 'disabled' : ''}>
                    <div class="live-room-song-list" id="livePlaylistCreateSongSearchResults"></div>
                </div>
                <div class="live-create-selected-songs" id="livePlaylistCreateSelectedSongs"></div>
            </section>
        </div>`
        : '';

    if (livePlaylistLoading) {
        content.innerHTML = `${createForm}<div class="live-room-notice">កំពុងភ្ជាប់...</div>`;
        renderLivePlaylistCreateSongResults();
        renderLivePlaylistCreateQueue();
        return;
    }

    if (livePlaylistLoadError) {
        content.innerHTML = `${createForm}
            <div class="live-room-notice">
                <p>កំហុសក្នុងការទាញយក Live Playlist</p>
                <button class="live-action-button" type="button" data-live-action="retry"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i> ព្យាយាមម្តងទៀត</button>
            </div>`;
        renderLivePlaylistCreateSongResults();
        renderLivePlaylistCreateQueue();
        return;
    }

    const roomsMarkup = livePlaylistRooms.map(room => {
        const currentSong = getLivePlaylistSong(room.currentSongId);
        const online = isLivePlaylistEditorOnline(room.editorHeartbeatAt);
        return `<article class="live-room-card">
            <div>
                <h3>${escapeHtml(room.name)}</h3>
                <p>${room.songIds.length} បទ${currentSong ? ` · ${escapeHtml(currentSong.title || 'មិនស្គាល់')}` : ''}</p>
                <span class="live-room-status${online ? '' : ' offline'}">${online ? 'Editor កំពុងអនឡាញ' : 'Editor មិនអនឡាញទេ'}</span>
            </div>
            <div class="live-room-card-actions">
                <button class="live-action-button primary" type="button" data-live-action="join-room" data-room-id="${escapeHtml(room.id)}">ចូលរួម</button>
                ${isLivePlaylistEditor() ? `<button class="live-action-button" type="button" data-live-action="manage-room" data-room-id="${escapeHtml(room.id)}">គ្រប់គ្រង</button>` : ''}
            </div>
        </article>`;
    }).join('');

    content.innerHTML = `${createForm}${roomsMarkup || '<div class="live-room-empty">មិនមាន Live Playlist កំពុងដំណើរការទេ</div>'}`;
    renderLivePlaylistCreateSongResults();
    renderLivePlaylistCreateQueue();
}

function renderLivePlaylistRoomLoading() {
    const content = document.getElementById('livePlaylistsContent');
    if (!content) return;
    content.innerHTML = '<div class="live-room-notice">កំពុងភ្ជាប់...</div>';
}

function transitionLiveSongImage(image, imageUrl, updateImage) {
    const sequence = ++liveSongImageTransitionSequence;
    let applied = false;
    clearTimeout(liveSongImageTransitionTimer);
    liveSongImageTransitionTimer = null;
    if (typeof Image === 'undefined') {
        updateImage();
        image.classList.remove('live-song-image-enter');
        void image.offsetWidth;
        image.classList.add('live-song-image-enter');
        return;
    }

    const applyUpdate = () => {
        if (applied || sequence !== liveSongImageTransitionSequence) return;
        applied = true;
        clearTimeout(liveSongImageTransitionTimer);
        if (!image.isConnected) return;

        updateImage();
        image.classList.remove('live-song-image-enter');
        void image.offsetWidth;
        image.classList.add('live-song-image-enter');
    };
    const preloadedImage = new Image();
    preloadedImage.onload = applyUpdate;
    preloadedImage.onerror = applyUpdate;
    preloadedImage.src = imageUrl;
    if (preloadedImage.complete) applyUpdate();
    else liveSongImageTransitionTimer = setTimeout(applyUpdate, 500);
}

function updateLivePlaylistRoomInPlace(room) {
    const content = document.getElementById('livePlaylistsContent');
    const panel = content && content.querySelector('[data-live-room-panel]');
    if (!panel ||
        panel.dataset.liveRoomId !== room.id ||
        panel.dataset.liveQueueKey !== JSON.stringify(room.songIds)) {
        return false;
    }

    const currentSongId = room.currentSongId || '';
    const song = getLivePlaylistSong(currentSongId);
    const slide = panel.querySelector('.live-shared-slide');
    const title = slide && slide.querySelector('.live-slide-title');
    const counter = slide && slide.querySelector('.live-slide-controls > span');
    if (title) title.textContent = song ? song.title || 'មិនស្គាល់' : 'មិនទាន់មានបទក្នុងបញ្ជីទេ';
    if (counter) {
        const index = room.songIds.indexOf(currentSongId);
        counter.textContent = `${song ? index + 1 : 0} / ${room.songIds.length}`;
    }
    if (panel.dataset.liveCurrentSongId !== currentSongId) {
        panel.querySelectorAll('[data-live-queue-song-id]').forEach(item => {
            item.classList.toggle('current', item.dataset.liveQueueSongId === currentSongId);
        });
    }

    if (slide) {
        const imageSlot = slide.querySelector('[data-live-shared-image], .live-room-empty');
        const imageUrl = song ? safeImageUrl(song.imageUrl) : '';
        if (imageUrl && imageSlot && imageSlot.matches('img')) {
            if (imageSlot.dataset.liveImageUrl !== imageUrl) {
                transitionLiveSongImage(imageSlot, imageUrl, () => {
                    imageSlot.dataset.liveImageUrl = imageUrl;
                    imageSlot.alt = song.title || 'រូបភាពបទចម្រៀង';
                    imageSlot.src = imageUrl;
                });
            }
        } else if (imageUrl) {
            const image = document.createElement('img');
            image.className = 'live-shared-image live-song-image-enter';
            image.dataset.liveSharedImage = '';
            image.dataset.liveImageUrl = imageUrl;
            image.alt = song.title || 'រូបភាពបទចម្រៀង';
            image.draggable = false;
            image.src = imageUrl;
            if (imageSlot) imageSlot.replaceWith(image);
        } else if (!imageUrl && imageSlot && imageSlot.matches('img')) {
            const empty = document.createElement('div');
            empty.className = 'live-room-empty';
            empty.textContent = song ? 'បទនេះមិនមានរូបភាពទេ' : 'បន្ថែមបទដើម្បីចាប់ផ្តើម Live';
            imageSlot.replaceWith(empty);
        }
    }
    panel.dataset.liveCurrentSongId = currentSongId;

    updateLivePlaylistPresenceLabel();
    return true;
}

function subscribeToLivePlaylistRoom(roomId) {
    livePlaylistRoomUnsubscribe = getLivePlaylistRoomCollection().doc(roomId).onSnapshot(snapshot => {
        if (!snapshot.exists) {
            handleLivePlaylistRoomEnded();
            return;
        }

        const room = normalizeLivePlaylistRoom(snapshot.id, snapshot.data());
        if (!room) {
            handleLivePlaylistRoomEnded();
            return;
        }

        const previousRoom = livePlaylistCurrentRoom;
        livePlaylistCurrentRoom = room;
        startLivePlaylistPresence(roomId);
        if (livePlaylistViewerActive) {
            syncLivePlaylistFullscreen(room, previousRoom);
        } else if (livePlaylistOpenViewerOnJoin) {
            if (openLivePlaylistFullscreen(room)) {
                livePlaylistOpenViewerOnJoin = false;
            } else if (!livePlaylistOpenViewerOnJoin && isLivePlaylistEditor()) {
                renderLivePlaylistRoom(room);
            }
        } else if (!updateLivePlaylistRoomInPlace(room)) {
            renderLivePlaylistRoom(room);
        }
    }, error => {
        console.error('Could not load Live Playlist room:', error);
        const content = document.getElementById('livePlaylistsContent');
        if (content) {
            content.innerHTML = '<div class="live-room-notice">កំហុសក្នុងការទាញយក Live Playlist</div>';
        }
        showToast('កំហុសក្នុងការទាញយក Live Playlist', 'error');
    });
}

function handleLivePlaylistRoomEnded() {
    if (livePlaylistViewerActive) closeFullScreenModalDirect();
    stopLivePlaylistHeartbeat();
    stopLivePlaylistPresenceRefresh();
    livePlaylistCurrentRoomId = null;
    livePlaylistCurrentRoom = null;
    livePlaylistRoomUnsubscribe = null;
    showToast('បន្ទប់ Live នេះបានបញ្ចប់ហើយ', 'info');
    renderLivePlaylistList();
}

function renderLivePlaylistRoom(room) {
    const content = document.getElementById('livePlaylistsContent');
    if (!content) return;
    const sourceTools = content.querySelector('[data-live-source-tools]');
    const moreActions = content.querySelector('[data-live-more-actions]');
    if (sourceTools) livePlaylistSourceToolsOpen = sourceTools.open;
    if (moreActions) livePlaylistMoreActionsOpen = moreActions.open;
    const focusedSearch = document.activeElement &&
        document.activeElement.matches('[data-live-song-search]') &&
        content.contains(document.activeElement);
    const searchSelectionStart = focusedSearch ? document.activeElement.selectionStart : null;
    const searchSelectionEnd = focusedSearch ? document.activeElement.selectionEnd : null;

    const title = document.getElementById('livePlaylistPageTitle');
    if (title) title.textContent = 'Live Playlist';
    const createButton = document.getElementById('createLivePlaylistButton');
    if (createButton) createButton.hidden = true;

    const currentSong = getLivePlaylistSong(room.currentSongId);
    const currentImageUrl = currentSong ? safeImageUrl(currentSong.imageUrl) : '';
    const currentIndex = room.songIds.indexOf(room.currentSongId);
    const slideMarkup = currentImageUrl
        ? `<img class="live-shared-image" data-live-shared-image data-live-image-url="${escapeHtml(currentImageUrl)}" src="${escapeHtml(currentImageUrl)}" alt="${escapeHtml(currentSong.title || 'រូបភាពបទចម្រៀង')}" draggable="false">`
        : `<div class="live-room-empty">${currentSong ? 'បទនេះមិនមានរូបភាពទេ' : 'បន្ថែមបទដើម្បីចាប់ផ្តើម Live'}</div>`;
    const slideControls = isLivePlaylistEditor() && room.songIds.length > 1
        ? `<div class="live-slide-controls">
            <button class="live-action-button" type="button" data-live-action="previous-song" aria-label="បទមុន" title="បទមុន" ${room.songIds.length < 2 ? 'disabled' : ''}><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
            <span>${currentSong ? `${currentIndex + 1} / ${room.songIds.length}` : `0 / ${room.songIds.length}`}</span>
            <button class="live-action-button" type="button" data-live-action="next-song" aria-label="បទបន្ទាប់" title="បទបន្ទាប់" ${room.songIds.length < 2 ? 'disabled' : ''}><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
        </div>`
        : `<div class="live-slide-controls"><span>${currentSong ? `${currentIndex + 1} / ${room.songIds.length}` : `0 / ${room.songIds.length}`}</span></div>`;
    const queueMarkup = room.songIds.length
        ? room.songIds.map((songId, index) => {
            const song = getLivePlaylistSong(songId);
            const titleText = song ? song.title || 'មិនស្គាល់' : songId;
            const artistText = song && song.artist ? `<p>${escapeHtml(song.artist)}</p>` : '';
            const current = room.currentSongId === songId;
            const editorActions = isLivePlaylistEditor()
                ? `<button class="live-action-button" type="button" data-live-action="move-up" data-song-id="${escapeHtml(songId)}" aria-label="ផ្លាស់ទីឡើង" title="ផ្លាស់ទីឡើង" ${index === 0 ? 'disabled' : ''}><i class="fa-solid fa-arrow-up" aria-hidden="true"></i></button>
                    <button class="live-action-button" type="button" data-live-action="move-down" data-song-id="${escapeHtml(songId)}" aria-label="ផ្លាស់ទីចុះ" title="ផ្លាស់ទីចុះ" ${index === room.songIds.length - 1 ? 'disabled' : ''}><i class="fa-solid fa-arrow-down" aria-hidden="true"></i></button>
                    <button class="live-action-button" type="button" data-live-action="set-current" data-song-id="${escapeHtml(songId)}" aria-label="ជ្រើសរើសជាបទបច្ចុប្បន្ន" title="ជ្រើសរើសជាបទបច្ចុប្បន្ន"><i class="fa-solid fa-bullseye" aria-hidden="true"></i></button>
                    <button class="live-action-button danger" type="button" data-live-action="remove-song" data-song-id="${escapeHtml(songId)}" aria-label="ដកបទចេញពីបញ្ជី" title="ដកបទចេញពីបញ្ជី"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>`
                : '';
            return `<article class="live-room-song${current ? ' current' : ''}" data-live-queue-song-id="${escapeHtml(songId)}">
                <div class="live-room-song-title">${index + 1}. ${escapeHtml(titleText)}${artistText}</div>
                <div class="live-room-song-actions">
                    ${editorActions}
                </div>
            </article>`;
        }).join('')
        : '<div class="live-room-empty">មិនទាន់មានបទក្នុងបញ្ជីទេ</div>';

    const editorTools = isLivePlaylistEditor()
        ? `<details class="live-room-source-picker" data-live-source-tools${livePlaylistSourceToolsOpen ? ' open' : ''}>
            <summary>
                <span><i class="fa-solid fa-plus" aria-hidden="true"></i> បន្ថែម ឬកែសម្រួលបទ</span>
                <i class="fa-solid fa-chevron-down live-disclosure-icon" aria-hidden="true"></i>
            </summary>
            <div class="live-room-source-content">
                <div class="live-playlist-import">
                    <label class="live-song-search-label" for="liveExistingPlaylistSelect">ជ្រើសពី Playlist ដែលមានស្រាប់</label>
                    <select id="liveExistingPlaylistSelect" class="live-playlist-source-select" ${!isLivePlaylistSourcesReady() || getLivePlaylistSourceNames().length === 0 ? 'disabled' : ''}>
                        ${getLivePlaylistSourceOptions()}
                    </select>
                    <p class="live-source-warning">ការជ្រើស Playlist នឹងជំនួសបទក្នុងបញ្ជី Live បច្ចុប្បន្ន។</p>
                    <button class="live-action-button primary" type="button" data-live-action="replace-from-playlist" ${!isLivePlaylistSourcesReady() || getLivePlaylistSourceNames().length === 0 ? 'disabled' : ''}>
                        <i class="fa-solid fa-arrow-right-arrow-left" aria-hidden="true"></i> ជ្រើស Playlist
                    </button>
                </div>
                <form class="live-room-song-search" data-live-song-search-form>
                    <h4>ឬបន្ថែមបទម្តងមួយ</h4>
                    <label class="live-song-search-label" for="livePlaylistSongSearch">ស្វែងរកបទ</label>
                    <input class="live-song-search-input" id="livePlaylistSongSearch" type="search" data-live-song-search autocomplete="off" placeholder="ស្វែងរកបទដើម្បីបន្ថែម" value="${escapeHtml(livePlaylistSongSearchQuery)}">
                    <div class="live-room-song-list" id="livePlaylistSongSearchResults"></div>
                </form>
            </div>
        </details>`
        : '';

    content.innerHTML = `<section class="live-room-panel" data-live-room-panel data-live-room-id="${escapeHtml(room.id)}" data-live-queue-key="${escapeHtml(JSON.stringify(room.songIds))}" data-live-current-song-id="${escapeHtml(room.currentSongId || '')}">
        ${isLivePlaylistEditor() ? `<div class="live-room-toolbar">
            ${room.songIds.length ? '<button class="live-action-button primary" type="button" data-live-action="open-fullscreen"><i class="fa-solid fa-expand" aria-hidden="true"></i> បើក Full Screen</button>' : ''}
            <details class="live-room-more-actions" data-live-more-actions${livePlaylistMoreActionsOpen ? ' open' : ''}>
                <summary class="live-action-button" aria-label="មុខងារបន្ថែម" title="មុខងារបន្ថែម"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i></summary>
                <div class="live-room-more-menu">
                    <button class="live-action-button danger" type="button" data-live-action="end-room"><i class="fa-solid fa-stop" aria-hidden="true"></i> បញ្ចប់ Live Playlist</button>
                </div>
            </details>
        </div>` : ''}
        <div class="live-room-panel-heading">
            <h3>${escapeHtml(room.name)}</h3>
            <span id="liveRoomPresenceStatus" class="live-room-presence" role="status"></span>
        </div>
        <div class="live-shared-slide">
            <div class="live-slide-title">${currentSong ? escapeHtml(currentSong.title || 'មិនស្គាល់') : 'មិនទាន់មានបទក្នុងបញ្ជីទេ'}</div>
            ${slideMarkup}
            ${slideControls}
            <p class="live-slide-follow-note">Editor ប្តូររូបភាព ឬបទ ក្រុមភ្លេងនឹងឃើញភ្លាមៗ</p>
        </div>
        <div class="live-room-queue">
            <div class="live-room-panel-heading"><strong>បញ្ជីបទ</strong><span>${room.songIds.length} បទ</span></div>
            ${queueMarkup}
        </div>
        ${isLivePlaylistEditor() ? editorTools : ''}
    </section>`;

    updateLivePlaylistPresenceLabel();
    startLivePlaylistPresenceRefresh();
    if (isLivePlaylistEditor()) renderLivePlaylistSongSearchResults();
    if (focusedSearch) {
        const nextSearch = content.querySelector('[data-live-song-search]');
        if (nextSearch) {
            nextSearch.focus({ preventScroll: true });
            if (searchSelectionStart !== null && searchSelectionEnd !== null) {
                nextSearch.setSelectionRange(searchSelectionStart, searchSelectionEnd);
            }
        }
    }
}

function updateLivePlaylistPresenceLabel() {
    const label = document.getElementById('liveRoomPresenceStatus');
    if (!label || !livePlaylistCurrentRoom) return;

    const online = isLivePlaylistEditorOnline(livePlaylistCurrentRoom.editorHeartbeatAt);
    label.textContent = isLivePlaylistEditor()
        ? 'អ្នកកំពុងគ្រប់គ្រង Live Playlist នេះ'
        : (online ? 'Editor កំពុងអនឡាញ' : 'Editor មិនអនឡាញទេ');
    label.classList.toggle('offline', !isLivePlaylistEditor() && !online);
}

function startLivePlaylistPresenceRefresh() {
    if (livePlaylistPresenceInterval) return;
    livePlaylistPresenceInterval = setInterval(updateLivePlaylistPresenceLabel, 30000);
}

function stopLivePlaylistPresenceRefresh() {
    if (livePlaylistPresenceInterval) clearInterval(livePlaylistPresenceInterval);
    livePlaylistPresenceInterval = null;
}

function startLivePlaylistPresence(roomId) {
    if (!isLivePlaylistEditor() || livePlaylistHeartbeatRoomId === roomId) return;
    stopLivePlaylistHeartbeat();
    livePlaylistHeartbeatRoomId = roomId;
    livePlaylistHeartbeatWarningShown = false;

    const heartbeat = () => {
        if (!isLivePlaylistEditor() || livePlaylistCurrentRoomId !== roomId) return;
        getLivePlaylistRoomCollection().doc(roomId).update({
            editorHeartbeatAt: firebase.firestore.FieldValue.serverTimestamp()
        }).then(() => {
            livePlaylistHeartbeatWarningShown = false;
        }).catch(error => {
            console.error('Could not refresh Live Playlist presence:', error);
            if (!livePlaylistHeartbeatWarningShown) {
                showToast('មិនអាចធ្វើបច្ចុប្បន្នភាពស្ថានភាព Live Playlist បានទេ', 'warning');
                livePlaylistHeartbeatWarningShown = true;
            }
        });
    };

    heartbeat();
    livePlaylistHeartbeatInterval = setInterval(heartbeat, LIVE_PLAYLIST_HEARTBEAT_INTERVAL_MS);
}

function stopLivePlaylistHeartbeat() {
    if (livePlaylistHeartbeatInterval) clearInterval(livePlaylistHeartbeatInterval);
    livePlaylistHeartbeatInterval = null;
    livePlaylistHeartbeatRoomId = null;
}

function renderLivePlaylistCreateSongResults() {
    const results = document.getElementById('livePlaylistCreateSongSearchResults');
    if (!results || !livePlaylistCreateOpen) return;

    const query = livePlaylistCreateSearchQuery.trim().toLocaleLowerCase();
    if (!query) {
        results.innerHTML = '<div class="live-room-notice">វាយឈ្មោះបទដើម្បីស្វែងរក</div>';
        return;
    }
    if (typeof isDataLoaded !== 'undefined' && !isDataLoaded) {
        results.innerHTML = '<div class="live-room-notice">កំពុងទាញយកបទចម្រៀង...</div>';
        return;
    }

    const selectedIds = new Set(livePlaylistCreateSongIds);
    const matches = (Array.isArray(songsList) ? songsList : [])
        .filter(song => song && song.id && !selectedIds.has(song.id))
        .filter(song => `${song.title || ''} ${song.artist || ''} ${song.album || ''}`.toLocaleLowerCase().includes(query))
        .slice(0, 12);
    results.innerHTML = matches.length
        ? matches.map(song => `<div class="live-room-song">
            <div class="live-room-song-title">${escapeHtml(song.title || 'មិនស្គាល់')}${song.artist ? `<p>${escapeHtml(song.artist)}</p>` : ''}</div>
            <button class="live-action-button" type="button" data-live-action="create-add-song" data-song-id="${escapeHtml(song.id)}" aria-label="បន្ថែមបទ"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
        </div>`).join('')
        : '<div class="live-room-notice">មិនមានបទដែលត្រូវគ្នាទេ</div>';
}

function renderLivePlaylistCreateQueue() {
    const queue = document.getElementById('livePlaylistCreateSelectedSongs');
    if (!queue || !livePlaylistCreateOpen) return;

    const items = livePlaylistCreateSongIds.map((songId, index) => {
        const song = getLivePlaylistSong(songId);
        return `<div class="live-room-song">
            <div class="live-room-song-title">${index + 1}. ${escapeHtml(song ? song.title || 'មិនស្គាល់' : songId)}${song && song.artist ? `<p>${escapeHtml(song.artist)}</p>` : ''}</div>
            <button class="live-action-button danger" type="button" data-live-action="create-remove-song" data-song-id="${escapeHtml(songId)}" aria-label="ដកបទចេញ"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
        </div>`;
    });
    queue.innerHTML = items.length
        ? `<div class="live-room-panel-heading"><strong>បទដែលនឹងដាក់ក្នុង Live</strong><span>${items.length} បទ</span></div>${items.join('')}`
        : '<div class="live-room-notice">មិនទាន់បានជ្រើសបទទេ (អាចបង្កើតបន្ទប់សិនក៏បាន)</div>';
}

function addSongToNewLivePlaylist(songId) {
    if (!isLivePlaylistEditor()) {
        showToast('អ្នកគ្មានសិទ្ធិជា Editor ទេ', 'error');
        return;
    }
    if (!getLivePlaylistSong(songId)) {
        showToast('មិនអាចរកឃើញបទចម្រៀងនេះទេ', 'warning');
        return;
    }
    if (livePlaylistCreateSongIds.includes(songId)) return;
    if (livePlaylistCreateSongIds.length >= LIVE_PLAYLIST_MAX_SONGS) {
        showToast('Live Playlist នេះមានបទច្រើនពេកហើយ', 'warning');
        return;
    }

    livePlaylistCreateSongIds.push(songId);
    renderLivePlaylistCreateSongResults();
    renderLivePlaylistCreateQueue();
}

function removeSongFromNewLivePlaylist(songId) {
    livePlaylistCreateSongIds = livePlaylistCreateSongIds.filter(id => id !== songId);
    renderLivePlaylistCreateSongResults();
    renderLivePlaylistCreateQueue();
}

function importPlaylistIntoNewLivePlaylist() {
    if (!isLivePlaylistEditor()) {
        showToast('អ្នកគ្មានសិទ្ធិជា Editor ទេ', 'error');
        return;
    }
    if (!isLivePlaylistSourcesReady()) {
        showToast('កំពុងទាញយកទិន្នន័យ Playlist និងបទចម្រៀង...', 'warning');
        return;
    }

    const select = document.getElementById('liveCreateExistingPlaylistSelect');
    const playlistName = select ? select.value : '';
    const sourceSongIds = playlistName && typeof playlists !== 'undefined'
        ? playlists[playlistName]
        : null;
    if (!Array.isArray(sourceSongIds)) {
        showToast('សូមជ្រើសរើស Playlist ដែលមានស្រាប់', 'warning');
        return;
    }

    const importedIds = getLivePlaylistImportSongIds(sourceSongIds, songsList);
    if (importedIds.length === 0) {
        showToast('Playlist នេះគ្មានបទដែលអាចបន្ថែមបានទេ', 'warning');
        return;
    }
    const newIds = importedIds.filter(songId => !livePlaylistCreateSongIds.includes(songId));
    if (newIds.length === 0) {
        showToast('បទពី Playlist នេះបានបន្ថែមរួចហើយ', 'info');
        return;
    }
    if (livePlaylistCreateSongIds.length + newIds.length > LIVE_PLAYLIST_MAX_SONGS) {
        showToast('Playlist នេះមានបទលើសកំណត់សម្រាប់ Live', 'warning');
        return;
    }

    livePlaylistCreateSongIds.push(...newIds);
    renderLivePlaylistCreateSongResults();
    renderLivePlaylistCreateQueue();
    showToast('បានបន្ថែមបទពី Playlist', 'success');
}

function renderLivePlaylistSongSearchResults() {
    const results = document.getElementById('livePlaylistSongSearchResults');
    const room = livePlaylistCurrentRoom;
    if (!results || !room) return;

    const query = livePlaylistSongSearchQuery.trim().toLocaleLowerCase();
    if (!query) {
        results.innerHTML = '<div class="live-room-notice">ស្វែងរកបទដើម្បីបន្ថែម</div>';
        return;
    }

    const queuedIds = new Set(room.songIds);
    const matches = (Array.isArray(songsList) ? songsList : [])
        .filter(song => song && song.id && !queuedIds.has(song.id))
        .filter(song => `${song.title || ''} ${song.artist || ''} ${song.album || ''}`.toLocaleLowerCase().includes(query))
        .slice(0, 12);

    results.innerHTML = matches.length
        ? matches.map(song => `<div class="live-room-song">
            <div class="live-room-song-title">${escapeHtml(song.title || 'មិនស្គាល់')}${song.artist ? `<p>${escapeHtml(song.artist)}</p>` : ''}</div>
            <button class="live-action-button" type="button" data-live-action="add-song" data-song-id="${escapeHtml(song.id)}" aria-label="បន្ថែមបទ"><i class="fa-solid fa-plus" aria-hidden="true"></i></button>
        </div>`).join('')
        : '<div class="live-room-notice">មិនមានបទដែលត្រូវគ្នាទេ</div>';
}

async function createLivePlaylistRoom(form) {
    if (!isLivePlaylistEditor()) {
        showToast('អ្នកគ្មានសិទ្ធិជា Editor ទេ', 'error');
        return;
    }

    const name = String(form.elements.roomName.value || '').trim();
    if (!name) {
        showToast('សូមបញ្ចូលឈ្មោះ Playlist', 'warning');
        return;
    }
    if (name.length > 80) {
        showToast('ឈ្មោះ Playlist វែងពេក', 'warning');
        return;
    }

    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.disabled = true;
    const songIds = getLivePlaylistImportSongIds(livePlaylistCreateSongIds, songsList);
    const roomRef = getLivePlaylistRoomCollection().doc();
    try {
        await roomRef.set({
            name,
            songIds,
            currentSongId: songIds[0] || null,
            active: true,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            editorHeartbeatAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        livePlaylistCreateOpen = false;
        livePlaylistCreateName = '';
        livePlaylistCreateSongIds = [];
        livePlaylistCreateSearchQuery = '';
        livePlaylistCurrentRoomId = roomRef.id;
        livePlaylistCurrentRoom = null;
        livePlaylistSongSearchQuery = '';
        renderLivePlaylistsView();
        showToast('បង្កើត Live Playlist រួចរាល់', 'success');
    } catch (error) {
        console.error('Could not create Live Playlist:', error);
        showToast('មិនអាចបង្កើត Live Playlist បានទេ', 'error');
        if (submit) submit.disabled = false;
    }
}

async function updateLivePlaylistQueue(action, songId) {
    if (!isLivePlaylistEditor() || !livePlaylistCurrentRoom || !livePlaylistCurrentRoomId) {
        showToast('អ្នកគ្មានសិទ្ធិជា Editor ទេ', 'error');
        return;
    }

    const roomId = livePlaylistCurrentRoomId;
    let songLimitReached = false;
    try {
        const updated = await db.runTransaction(transaction => {
            const roomRef = getLivePlaylistRoomCollection().doc(roomId);
            return transaction.get(roomRef).then(snapshot => {
                const room = snapshot.exists
                    ? normalizeLivePlaylistRoom(snapshot.id, snapshot.data())
                    : null;
                if (!room) throw new Error('Live Playlist room is no longer active');

                const update = buildLivePlaylistQueueUpdate(room, action, songId);
                if (!update) {
                    songLimitReached = action === 'add' && room.songIds.length >= LIVE_PLAYLIST_MAX_SONGS;
                    return false;
                }

                transaction.update(roomRef, {
                    ...update,
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                return true;
            });
        });
        if (!updated) {
            if (songLimitReached) showToast('Live Playlist នេះមានបទច្រើនពេកហើយ', 'warning');
            return;
        }
        if (action === 'add') showToast('បទត្រូវបានបន្ថែម', 'success');
    } catch (error) {
        console.error('Could not update Live Playlist:', error);
        showToast('មិនអាចកែប្រែ Live Playlist បានទេ', 'error');
    }
}

async function importExistingPlaylistIntoLive() {
    if (!isLivePlaylistEditor() || !livePlaylistCurrentRoomId) {
        showToast('អ្នកគ្មានសិទ្ធិជា Editor ទេ', 'error');
        return;
    }
    if (!isLivePlaylistSourcesReady()) {
        showToast('កំពុងទាញយកទិន្នន័យ Playlist និងបទចម្រៀង...', 'warning');
        return;
    }

    const select = document.getElementById('liveExistingPlaylistSelect');
    const playlistName = select ? select.value : '';
    const sourceSongIds = playlistName && typeof playlists !== 'undefined'
        ? playlists[playlistName]
        : null;
    if (!Array.isArray(sourceSongIds)) {
        showToast('សូមជ្រើសរើស Playlist ដែលមានស្រាប់', 'warning');
        return;
    }

    const songIds = getLivePlaylistImportSongIds(sourceSongIds, songsList);
    if (songIds.length === 0) {
        showToast('Playlist នេះគ្មានបទដែលអាចបន្ថែមបានទេ', 'warning');
        return;
    }
    if (songIds.length > LIVE_PLAYLIST_MAX_SONGS) {
        showToast('Playlist នេះមានបទលើសកំណត់សម្រាប់ Live', 'warning');
        return;
    }

    showCustomConfirm(
        'ជំនួសបញ្ជី Live',
        'Playlist ដែលបានជ្រើសនឹងជំនួសបទក្នុងបញ្ជី Live បច្ចុប្បន្ន។',
        async () => {
            const roomId = livePlaylistCurrentRoomId;
            try {
                await db.runTransaction(transaction => {
                    const roomRef = getLivePlaylistRoomCollection().doc(roomId);
                    return transaction.get(roomRef).then(snapshot => {
                        const room = snapshot.exists
                            ? normalizeLivePlaylistRoom(snapshot.id, snapshot.data())
                            : null;
                        if (!room) throw new Error('Live Playlist room is no longer active');

                        transaction.update(roomRef, {
                            songIds,
                            currentSongId: songIds[0],
                            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                        });
                    });
                });
                showToast('បញ្ជី Live ត្រូវបានជំនួសរួចរាល់', 'success');
            } catch (error) {
                console.error('Could not replace the Live Playlist queue:', error);
                showToast('មិនអាចជំនួសបញ្ជី Live បានទេ', 'error');
            }
        }
    );
}

function renderLivePlaylistFullscreenContent(song = currentFilteredSongs[currentFullscreenIndex]) {
    if (!song) return;
    const hasLyrics = Boolean(song.lyrics && song.lyrics.length > 5);
    const modal = document.getElementById('fullScreenModal');
    const title = document.getElementById('fullScreenTitle');
    const counter = document.getElementById('pageCounter');
    const image = document.getElementById('fullScreenImg');
    const lyrics = document.getElementById('fullScreenLyrics');
    const transpose = document.getElementById('transposeControls');
    const toolsButton = document.getElementById('toolbarToolsBtn');
    const autoScrollButton = document.getElementById('autoScrollToggleBtn');
    const autoScrollPanel = document.getElementById('autoScrollSpeedPanel');
    const metronomePanel = document.getElementById('metronomePanel');

    if (typeof isMetronomePlaying !== 'undefined' &&
        isMetronomePlaying &&
        typeof toggleMetronomePlay === 'function') {
        toggleMetronomePlay();
    }
    if (modal) modal.classList.toggle('lyrics-mode', hasLyrics);
    if (title) title.textContent = song.title || 'រូបភាព';
    if (counter) counter.textContent = `${currentFullscreenIndex + 1} / ${currentFilteredSongs.length}`;
    if (hasLyrics) {
        if (image) image.style.display = 'none';
        if (lyrics) {
            lyrics.style.display = 'block';
            renderLyricsToHTML(song.lyrics);
        }
    } else {
        if (image) {
            image.style.display = 'block';
            image.src = safeImageUrl(song.imageUrl) || 'https://via.placeholder.com/300x400?text=No+Image';
            image.alt = song.title || 'រូបភាពបទចម្រៀង';
        }
        if (lyrics) lyrics.style.display = 'none';
    }
    if (transpose) {
        transpose.style.display = hasLyrics ? 'flex' : 'none';
        transpose.classList.remove('show-tools');
    }
    if (toolsButton) toolsButton.style.display = hasLyrics ? 'flex' : 'none';
    if (autoScrollButton) autoScrollButton.style.display = 'none';
    if (autoScrollPanel) autoScrollPanel.style.display = 'none';
    if (metronomePanel) metronomePanel.style.display = 'none';
    currentRotation = 0;
    resetZoomState();
}

function openLivePlaylistFullscreen(room) {
    if (!room || !Array.isArray(room.songIds) || room.songIds.length === 0) {
        livePlaylistOpenViewerOnJoin = false;
        showToast('Live Playlist មិនទាន់មានបទទេ', 'warning');
        if (!isLivePlaylistEditor()) returnToLivePlaylistList();
        return false;
    }

    const liveSongs = room.songIds.map(getLivePlaylistSong).filter(Boolean);
    const currentSongIndex = liveSongs.findIndex(song => song.id === room.currentSongId);
    if (currentSongIndex === -1) {
        if (typeof isDataLoaded !== 'undefined' && !isDataLoaded) return false;
        livePlaylistOpenViewerOnJoin = false;
        showToast('មិនអាចបង្ហាញរូបភាពបទបច្ចុប្បន្នបានទេ', 'warning');
        if (!isLivePlaylistEditor()) returnToLivePlaylistList();
        return false;
    }

    if (livePlaylistViewerActive) {
        syncLivePlaylistFullscreen(room, livePlaylistCurrentRoom);
        return true;
    }

    livePlaylistPreviousFilteredSongs = currentFilteredSongs;
    livePlaylistPreviousFullscreenIndex = currentFullscreenIndex;
    currentFilteredSongs = liveSongs;
    currentFullscreenIndex = currentSongIndex;
    livePlaylistViewerActive = true;

    const modal = document.getElementById('fullScreenModal');
    if (modal) {
        modal.classList.add('live-shared-viewer');
        modal.classList.toggle('live-shared-viewer-readonly', !isLivePlaylistEditor());
    }
    openFullScreenModal(room.currentSongId);
    return true;
}

function syncLivePlaylistFullscreen(room, previousRoom = null, forceRefresh = false, refreshSongContent = true) {
    if (!livePlaylistViewerActive) return false;

    const liveSongs = room.songIds.map(getLivePlaylistSong).filter(Boolean);
    const currentSongIndex = liveSongs.findIndex(song => song.id === room.currentSongId);
    if (currentSongIndex === -1) {
        if (typeof isDataLoaded !== 'undefined' && !isDataLoaded) return false;
        closeFullScreenModalDirect();
        showToast('មិនអាចបង្ហាញរូបភាពបទបច្ចុប្បន្នបានទេ', 'warning');
        return false;
    }

    const songChanged = !previousRoom || previousRoom.currentSongId !== room.currentSongId;
    const queueChanged = !previousRoom ||
        previousRoom.songIds.length !== room.songIds.length ||
        previousRoom.songIds.some((songId, index) => songId !== room.songIds[index]);
    currentFilteredSongs = liveSongs;
    currentFullscreenIndex = currentSongIndex;
    const modal = document.getElementById('fullScreenModal');
    if (modal) {
        modal.classList.toggle('live-shared-viewer-readonly', !isLivePlaylistEditor());
    }
    if (modal && modal.classList.contains('active')) {
        if (forceRefresh && !refreshSongContent) {
            const song = liveSongs[currentSongIndex];
            const imageUrl = song && !(song.lyrics && song.lyrics.length > 5)
                ? safeImageUrl(song.imageUrl)
                : '';
            const image = document.getElementById('fullScreenImg');
            const displayedImageUrl = imageUrl || 'https://via.placeholder.com/300x400?text=No+Image';
            if (image && image.src !== displayedImageUrl) {
                transitionLiveSongImage(image, displayedImageUrl, () => {
                    image.src = displayedImageUrl;
                    image.alt = song.title || 'រូបភាពបទចម្រៀង';
                });
            }
            const title = document.getElementById('fullScreenTitle');
            if (title) title.textContent = song.title || 'រូបភាព';
        } else if (forceRefresh || songChanged) {
            const song = liveSongs[currentSongIndex];
            const imageUrl = song && !(song.lyrics && song.lyrics.length > 5)
                ? safeImageUrl(song.imageUrl)
                : '';
            const image = document.getElementById('fullScreenImg');
            if (!forceRefresh && imageUrl && image) {
                transitionLiveSongImage(image, imageUrl, updateFullScreenContent);
            } else {
                updateFullScreenContent();
            }
        } else if (queueChanged) {
            const pageCounter = document.getElementById('pageCounter');
            if (pageCounter) pageCounter.innerText = `${currentFullscreenIndex + 1} / ${currentFilteredSongs.length}`;
        }
    }
    return true;
}

function handleLivePlaylistFullscreenSlide(direction) {
    if (!livePlaylistViewerActive) return false;
    if (!isLivePlaylistEditor()) return true;
    updateLivePlaylistQueue(direction > 0 ? 'next' : 'previous');
    return true;
}

function closeLivePlaylistViewer() {
    if (!livePlaylistViewerActive) return false;

    livePlaylistViewerActive = false;
    liveSongImageTransitionSequence++;
    clearTimeout(liveSongImageTransitionTimer);
    liveSongImageTransitionTimer = null;
    const modal = document.getElementById('fullScreenModal');
    if (modal) {
        modal.classList.remove('live-shared-viewer', 'live-shared-viewer-readonly');
    }
    if (livePlaylistPreviousFilteredSongs) {
        currentFilteredSongs = livePlaylistPreviousFilteredSongs;
    }
    if (livePlaylistPreviousFullscreenIndex !== null) {
        currentFullscreenIndex = livePlaylistPreviousFullscreenIndex;
    }
    livePlaylistPreviousFilteredSongs = null;
    livePlaylistPreviousFullscreenIndex = null;

    if (isLivePlaylistEditor() && livePlaylistCurrentRoom) {
        renderLivePlaylistRoom(livePlaylistCurrentRoom);
    } else {
        returnToLivePlaylistList();
    }
    return true;
}

function returnToLivePlaylistList() {
    stopLivePlaylistHeartbeat();
    stopLivePlaylistPresenceRefresh();
    if (livePlaylistRoomUnsubscribe) livePlaylistRoomUnsubscribe();
    livePlaylistRoomUnsubscribe = null;
    livePlaylistCurrentRoomId = null;
    livePlaylistCurrentRoom = null;
    livePlaylistOpenViewerOnJoin = false;
    livePlaylistSongSearchQuery = '';
    livePlaylistSourceToolsOpen = false;
    livePlaylistMoreActionsOpen = false;
    const createButton = document.getElementById('createLivePlaylistButton');
    if (createButton) createButton.hidden = !isLivePlaylistEditor();
    renderLivePlaylistList();
}

function handleLivePlaylistHeaderBack() {
    if (livePlaylistCurrentRoomId && isLivePlaylistEditor()) {
        returnToLivePlaylistList();
        return;
    }
    switchTab('playlists');
}

function endLivePlaylistRoom() {
    if (!isLivePlaylistEditor() || !livePlaylistCurrentRoomId) {
        showToast('អ្នកគ្មានសិទ្ធិជា Editor ទេ', 'error');
        return;
    }

    const roomId = livePlaylistCurrentRoomId;
    showCustomConfirm('បញ្ចប់ Live Playlist', 'តើអ្នកចង់បញ្ចប់ Live Playlist នេះមែនទេ?', async () => {
        try {
            await getLivePlaylistRoomCollection().doc(roomId).delete();
        } catch (error) {
            console.error('Could not end Live Playlist:', error);
            showToast('មិនអាចបញ្ចប់ Live Playlist បានទេ', 'error');
        }
    });
}

function handleLivePlaylistClick(event) {
    const button = event.target.closest('[data-live-action]');
    if (!button) return;

    const action = button.dataset.liveAction;
    const songId = button.dataset.songId;
    const roomId = button.dataset.roomId;
    if (action === 'toggle-create') {
        livePlaylistCreateOpen = !livePlaylistCreateOpen;
        if (livePlaylistCreateOpen) {
            livePlaylistCreateName = '';
            livePlaylistCreateSongIds = [];
            livePlaylistCreateSearchQuery = '';
        } else {
            resetLivePlaylistCreateDraft();
        }
        renderLivePlaylistList();
        if (livePlaylistCreateOpen) {
            const input = document.getElementById('livePlaylistNameInput');
            if (input) input.focus();
        }
    } else if (action === 'cancel-create') {
        livePlaylistCreateOpen = false;
        resetLivePlaylistCreateDraft();
        renderLivePlaylistList();
    } else if (action === 'create-import-playlist') {
        importPlaylistIntoNewLivePlaylist();
    } else if (action === 'create-add-song') {
        addSongToNewLivePlaylist(songId);
    } else if (action === 'create-remove-song') {
        removeSongFromNewLivePlaylist(songId);
    } else if (action === 'retry') {
        if (livePlaylistListUnsubscribe) livePlaylistListUnsubscribe();
        livePlaylistListUnsubscribe = null;
        subscribeToLivePlaylistRooms();
    } else if (action === 'join-room') {
        livePlaylistCurrentRoomId = roomId;
        livePlaylistCurrentRoom = null;
        livePlaylistOpenViewerOnJoin = true;
        livePlaylistSongSearchQuery = '';
        renderLivePlaylistsView();
    } else if (action === 'manage-room') {
        livePlaylistCurrentRoomId = roomId;
        livePlaylistCurrentRoom = null;
        livePlaylistOpenViewerOnJoin = false;
        livePlaylistSongSearchQuery = '';
        renderLivePlaylistsView();
    } else if (action === 'open-fullscreen' && livePlaylistCurrentRoom) {
        livePlaylistOpenViewerOnJoin = true;
        if (openLivePlaylistFullscreen(livePlaylistCurrentRoom)) {
            livePlaylistOpenViewerOnJoin = false;
        }
    } else if (action === 'back-to-rooms') {
        returnToLivePlaylistList();
    } else if (action === 'add-song') {
        updateLivePlaylistQueue('add', songId);
    } else if (action === 'replace-from-playlist') {
        importExistingPlaylistIntoLive();
    } else if (action === 'remove-song' || action === 'set-current' || action === 'move-up' || action === 'move-down') {
        const actionMap = {
            'remove-song': 'remove',
            'set-current': 'select',
            'move-up': 'up',
            'move-down': 'down'
        };
        updateLivePlaylistQueue(actionMap[action], songId);
    } else if (action === 'next-song') {
        updateLivePlaylistQueue('next');
    } else if (action === 'previous-song') {
        updateLivePlaylistQueue('previous');
    } else if (action === 'end-room') {
        endLivePlaylistRoom();
    }
}

function handleLivePlaylistTouchStart(event) {
    if (!isLivePlaylistEditor() || !event.target.closest('[data-live-shared-image]') || event.touches.length !== 1) {
        livePlaylistSwipeStart = null;
        return;
    }

    livePlaylistSwipeStart = {
        x: event.touches[0].clientX,
        y: event.touches[0].clientY
    };
}

function handleLivePlaylistTouchEnd(event) {
    if (!livePlaylistSwipeStart || event.changedTouches.length !== 1) {
        livePlaylistSwipeStart = null;
        return;
    }

    const deltaX = event.changedTouches[0].clientX - livePlaylistSwipeStart.x;
    const deltaY = event.changedTouches[0].clientY - livePlaylistSwipeStart.y;
    livePlaylistSwipeStart = null;
    if (Math.abs(deltaX) < 55 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;

    updateLivePlaylistQueue(deltaX < 0 ? 'next' : 'previous');
}

function handleLivePlaylistSubmit(event) {
    if (event.target.matches('[data-live-create-form]')) {
        event.preventDefault();
        createLivePlaylistRoom(event.target);
    }
    if (event.target.matches('[data-live-song-search-form]')) {
        event.preventDefault();
    }
}

function handleLivePlaylistInput(event) {
    if (event.target.matches('[data-live-create-name]')) {
        livePlaylistCreateName = event.target.value;
        return;
    }
    if (event.target.matches('[data-live-create-song-search]')) {
        livePlaylistCreateSearchQuery = event.target.value;
        renderLivePlaylistCreateSongResults();
        return;
    }
    if (event.target.matches('[data-live-song-search]')) {
        livePlaylistSongSearchQuery = event.target.value;
        renderLivePlaylistSongSearchResults();
    }
}

function updateLivePlaylistRoleUI() {
    const createButton = document.getElementById('createLivePlaylistButton');
    if (createButton) {
        createButton.hidden = !isLivePlaylistEditor() || Boolean(livePlaylistCurrentRoomId);
    }
    if (!isLivePlaylistEditor()) {
        stopLivePlaylistHeartbeat();
    } else if (livePlaylistCurrentRoomId && livePlaylistCurrentRoom) {
        startLivePlaylistPresence(livePlaylistCurrentRoomId);
    }
    const fullScreenModal = document.getElementById('fullScreenModal');
    if (fullScreenModal && livePlaylistViewerActive) {
        fullScreenModal.classList.toggle('live-shared-viewer-readonly', !isLivePlaylistEditor());
    }

    const view = document.getElementById('viewLivePlaylists');
    if (view && view.classList.contains('active')) renderLivePlaylistsView();
}

function closeLivePlaylistsView() {
    liveSongImageTransitionSequence++;
    clearTimeout(liveSongImageTransitionTimer);
    liveSongImageTransitionTimer = null;
    if (livePlaylistViewerActive && typeof closeFullScreenModalDirect === 'function') {
        closeFullScreenModalDirect();
    }
    if (livePlaylistListUnsubscribe) livePlaylistListUnsubscribe();
    if (livePlaylistRoomUnsubscribe) livePlaylistRoomUnsubscribe();
    livePlaylistListUnsubscribe = null;
    livePlaylistRoomUnsubscribe = null;
    stopLivePlaylistHeartbeat();
    stopLivePlaylistPresenceRefresh();
}

document.addEventListener('DOMContentLoaded', () => {
    const view = document.getElementById('viewLivePlaylists');
    if (!view) return;
    view.addEventListener('click', handleLivePlaylistClick);
    view.addEventListener('submit', handleLivePlaylistSubmit);
    view.addEventListener('input', handleLivePlaylistInput);
    view.addEventListener('touchstart', handleLivePlaylistTouchStart, { passive: true });
    view.addEventListener('touchend', handleLivePlaylistTouchEnd, { passive: true });
    view.addEventListener('touchcancel', () => {
        livePlaylistSwipeStart = null;
    }, { passive: true });
});
