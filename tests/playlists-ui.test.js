const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(
    path.join(__dirname, '..', 'app.js'),
    'utf8'
);
const indexSource = fs.readFileSync(
    path.join(__dirname, '..', 'index.html'),
    'utf8'
);
function extractFunction(name) {
    const start = appSource.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `Could not find ${name}`);
    const end = appSource.indexOf('\n}\n', start);
    assert.notEqual(end, -1, `Could not find the end of ${name}`);
    return appSource.slice(start, end + 2);
}

function createRenderContext(playlists) {
    const grid = { innerHTML: '' };
    const createButton = { hidden: false };
    const context = vm.createContext({
        document: {
            getElementById(id) {
                return {
                    playlistsGrid: grid,
                    createPlaylistButton: createButton
                }[id] || null;
            }
        },
        escapeHtml(value) {
            return String(value).replace(/[&<>"']/g, '');
        },
        getCollectionSkeletonHTML() {
            return '<div class="skeleton"></div>';
        },
        isDataLoaded: true,
        playlists
    });

    vm.runInContext(extractFunction('renderPlaylistsView'), context);
    return { context, grid, createButton };
}

test('Live is directly available from the home shortcuts instead of the Playlist header', () => {
    const shortcutStart = indexSource.indexOf('<div class="home-quick-modern">');
    const shortcutEnd = indexSource.indexOf(
        '<section class="home-section-modern christmas-featured-section"',
        shortcutStart
    );
    const shortcuts = indexSource.slice(shortcutStart, shortcutEnd);
    const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');

    assert.notEqual(shortcutStart, -1);
    assert.notEqual(shortcutEnd, -1);
    assert.equal((shortcuts.match(/class="quick-btn-modern"/g) || []).length, 5);
    assert.match(shortcuts, /onclick="switchTab\('livePlaylists'\)"/);
    assert.doesNotMatch(indexSource, /class="playlist-live-button"/);
    assert.doesNotMatch(indexSource, /class="live-playlist-modal-link"/);
    assert.match(css, /\.home-quick-modern\s*\{[^}]*repeat\(5,/);
});

test('empty Playlist view offers creation and hides the corner button', () => {
    const { context, grid, createButton } = createRenderContext({ Favorite: [] });
    vm.runInContext('renderPlaylistsView()', context);

    assert.equal(createButton.hidden, true);
    assert.match(grid.innerHTML, /ពុំទាន់មាន Playlist ទេ/);
    assert.match(grid.innerHTML, /empty-playlist-create-button/);
});

test('populated Playlist view shows only custom playlists and the corner button', () => {
    const { context, grid, createButton } = createRenderContext({
        Favorite: ['song-1'],
        Sunday: ['song-2'],
        Practice: []
    });
    vm.runInContext('renderPlaylistsView()', context);

    assert.equal(createButton.hidden, false);
    assert.equal((grid.innerHTML.match(/class="folder-card"/g) || []).length, 2);
    assert.match(grid.innerHTML, /Sunday/);
    assert.match(grid.innerHTML, /Practice/);
    assert.doesNotMatch(grid.innerHTML, /Favorite/);
    assert.doesNotMatch(grid.innerHTML, /empty-playlist-create-button/);
});

test('empty Playlist prompt waits for data and opens only once', () => {
    let openCount = 0;
    const view = { classList: { contains: () => true } };
    const context = vm.createContext({
        document: { getElementById: () => view },
        hasAutoPromptedPlaylistCreation: false,
        openCreatePlaylistModal() {
            openCount++;
        },
        playlistCreationPromptPending: true,
        playlistDataLoadFailed: false,
        playlistDataReady: false,
        playlists: {}
    });
    vm.runInContext(extractFunction('maybeOpenEmptyPlaylistCreateModal'), context);

    vm.runInContext('maybeOpenEmptyPlaylistCreateModal()', context);
    assert.equal(openCount, 0);
    assert.equal(context.playlistCreationPromptPending, true);

    context.playlistDataReady = true;
    vm.runInContext('maybeOpenEmptyPlaylistCreateModal()', context);
    assert.equal(openCount, 1);
    assert.equal(context.hasAutoPromptedPlaylistCreation, true);
    assert.equal(context.playlistCreationPromptPending, false);

    context.playlistCreationPromptPending = true;
    vm.runInContext('maybeOpenEmptyPlaylistCreateModal()', context);
    assert.equal(openCount, 1);
});

function createAddSongContext(playlists) {
    const elements = {
        playlistTargetSongId: { value: '' },
        newPlaylistName: { value: '' },
        playlistModalTitle: { textContent: '' },
        playlistCreateFields: { hidden: false },
        showPlaylistCreateFieldsBtn: { hidden: true },
        existingPlaylistsContainer: { style: { display: 'none' } },
        existingPlaylistsList: { innerHTML: '' },
        adminSetlistContainer: { style: { display: 'none' } }
    };
    const context = vm.createContext({
        pendingPlaylistSongId: null,
        playlists,
        globalSetlists: {},
        isEditor: false,
        document: {
            body: { classList: { add() {} } },
            getElementById(id) {
                return elements[id] || null;
            }
        },
        escapeHtml(value) {
            return String(value);
        },
        showToast() {},
        openModal() {}
    });

    vm.runInContext(extractFunction('setPlaylistCreateFieldsVisible'), context);
    vm.runInContext(extractFunction('beginAddSongToPlaylist'), context);
    return { context, elements };
}

test('adding a song hides the create form when playlists already exist', () => {
    const { context, elements } = createAddSongContext({ Worship: ['song-1'] });
    vm.runInContext('beginAddSongToPlaylist("song-2")', context);

    assert.equal(elements.playlistCreateFields.hidden, true);
    assert.equal(elements.showPlaylistCreateFieldsBtn.hidden, false);
    assert.match(elements.existingPlaylistsList.innerHTML, /Worship/);

    vm.runInContext('setPlaylistCreateFieldsVisible(true)', context);
    assert.equal(elements.playlistCreateFields.hidden, false);
    assert.equal(elements.showPlaylistCreateFieldsBtn.hidden, true);
});

test('adding a song shows the create form when no playlists exist', () => {
    const { context, elements } = createAddSongContext({ Favorite: [] });
    vm.runInContext('beginAddSongToPlaylist("song-2")', context);

    assert.equal(elements.playlistCreateFields.hidden, false);
    assert.equal(elements.showPlaylistCreateFieldsBtn.hidden, true);
    assert.match(elements.existingPlaylistsList.innerHTML, /មិនទាន់មាន Playlist/);
    assert.equal(context.pendingPlaylistSongId, 'song-2');
});

test('selecting a Playlist adds the pending song, while normal card clicks browse it', () => {
    let browseTarget = null;
    let syncCount = 0;
    const toasts = [];
    const target = { value: 'song-2' };
    const context = vm.createContext({
        document: {
            getElementById(id) {
                return id === 'playlistTargetSongId' ? target : null;
            }
        },
        pendingPlaylistSongId: 'song-2',
        playlists: { Worship: ['song-1'] },
        closeModal() {},
        filterByPlaylist(name) {
            browseTarget = name;
        },
        renderPlaylistsView() {},
        showToast(...args) {
            toasts.push(args);
        },
        syncPlaylistsToCloud() {
            syncCount++;
        },
        writeStoredJson() {
            return true;
        }
    });
    vm.runInContext(extractFunction('addSongToPlaylist'), context);
    vm.runInContext(extractFunction('selectPlaylistCard'), context);

    vm.runInContext('selectPlaylistCard("Worship")', context);
    assert.deepEqual(Array.from(context.playlists.Worship), ['song-1', 'song-2']);
    assert.equal(context.pendingPlaylistSongId, null);
    assert.equal(browseTarget, null);
    assert.equal(syncCount, 1);
    assert.equal(toasts[0][1], 'success');

    vm.runInContext('selectPlaylistCard("Worship")', context);
    assert.equal(browseTarget, 'Worship');
});

test('creating a Playlist from the add-song flow includes the pending song', () => {
    const input = { value: 'New Worship' };
    const target = { value: 'song-2' };
    const context = vm.createContext({
        document: {
            getElementById(id) {
                return id === 'newPlaylistName' ? input : target;
            }
        },
        pendingPlaylistSongId: 'song-2',
        playlists: {},
        closeModal() {},
        renderPlaylistsView() {},
        showToast() {},
        syncPlaylistsToCloud() {},
        writeStoredJson() {
            return true;
        }
    });

    vm.runInContext(extractFunction('saveNewPlaylist'), context);
    vm.runInContext('saveNewPlaylist()', context);

    assert.deepEqual(Array.from(context.playlists['New Worship']), ['song-2']);
    assert.equal(context.pendingPlaylistSongId, null);
    assert.equal(target.value, '');
});

test('playlist creation and the Editor setlist chooser stay separate', () => {
    const elements = {
        playlistTargetSongId: { value: 'old-song' },
        newPlaylistName: { value: 'old-name' },
        playlistModalTitle: { textContent: '' },
        playlistCreateFields: { hidden: true },
        showPlaylistCreateFieldsBtn: { hidden: false },
        existingPlaylistsContainer: { style: { display: 'none' } },
        adminSetlistContainer: { style: { display: 'block' } },
        existingSetlistsList: { innerHTML: '' },
        playlistModal: { classList: { add() {} } }
    };
    const context = vm.createContext({
        document: {
            body: { classList: { add() {} } },
            getElementById(id) {
                return elements[id] || null;
            }
        },
        escapeHtml(value) {
            return String(value);
        },
        globalSetlists: { 'សប្តាហ៍ 1': ['song-1'] },
        pendingPlaylistSongId: 'song-2',
        isEditor: true,
        openModal() {},
    });

    vm.runInContext(extractFunction('setPlaylistCreateFieldsVisible'), context);
    vm.runInContext(extractFunction('openCreatePlaylistModal'), context);
    vm.runInContext(extractFunction('getSortedSetlistNames'), context);
    vm.runInContext(extractFunction('renderSetlistButtonsInModal'), context);
    vm.runInContext(extractFunction('openSetlistChooserModal'), context);

    vm.runInContext('openCreatePlaylistModal()', context);
    assert.equal(elements.playlistTargetSongId.value, 'song-2');
    assert.equal(elements.newPlaylistName.value, '');
    assert.equal(elements.playlistCreateFields.hidden, false);
    assert.equal(elements.adminSetlistContainer.style.display, 'none');

    vm.runInContext('openSetlistChooserModal("song-3")', context);
    assert.equal(elements.playlistTargetSongId.value, 'song-3');
    assert.equal(elements.playlistCreateFields.hidden, true);
    assert.equal(elements.adminSetlistContainer.style.display, 'block');
    assert.equal(elements.existingSetlistsList.innerHTML.includes('សប្តាហ៍ 1'), true);
});
