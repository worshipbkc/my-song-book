const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(
    path.join(__dirname, '..', 'app.js'),
    'utf8'
);
const htmlSource = fs.readFileSync(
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

test('adding a song opens the Playlist screen without opening a chooser modal', () => {
    const visitedTabs = [];
    const context = vm.createContext({
        pendingPlaylistSongId: null,
        showToast() {},
        switchTab(tabName) {
            visitedTabs.push(tabName);
        }
    });

    vm.runInContext(extractFunction('beginAddSongToPlaylist'), context);
    vm.runInContext('beginAddSongToPlaylist("song-2")', context);

    assert.deepEqual(visitedTabs, ['playlists']);
    assert.equal(context.pendingPlaylistSongId, 'song-2');
    assert.doesNotMatch(htmlSource, /existingPlaylistChooserSection/);
});

test('selecting a Playlist adds the pending song, while normal card clicks browse it', () => {
    let browseTarget = null;
    let syncCount = 0;
    const toasts = [];
    const context = vm.createContext({
        pendingPlaylistSongId: 'song-2',
        playlists: { Worship: ['song-1'] },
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

    vm.runInContext(extractFunction('openCreatePlaylistModal'), context);
    vm.runInContext(extractFunction('getSortedSetlistNames'), context);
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
