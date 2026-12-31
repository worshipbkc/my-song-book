const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
    path.join(__dirname, '..', 'live-playlists.js'),
    'utf8'
).replace(/\r\n/g, '\n');

function extractFunction(name) {
    const start = source.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `Could not find ${name}`);
    const end = source.indexOf('\n}\n', start);
    assert.notEqual(end, -1, `Could not find the end of ${name}`);
    return source.slice(start, end + 2);
}

function extractAsyncFunction(name) {
    const start = source.indexOf(`async function ${name}(`);
    assert.notEqual(start, -1, `Could not find ${name}`);
    const end = source.indexOf('\n}\n', start);
    assert.notEqual(end, -1, `Could not find the end of ${name}`);
    return source.slice(start, end + 2);
}

function loadHelpers(...names) {
    const context = vm.createContext({});
    const declarations = [
        'const LIVE_PLAYLIST_MAX_SONGS = 200;',
        'const LIVE_PLAYLIST_EDITOR_STALE_MS = 120000;',
        ...names.map(extractFunction)
    ];
    vm.runInContext(declarations.join('\n'), context);
    return context;
}

test('room normalization rejects inactive or malformed rooms and repairs selection', () => {
    const context = loadHelpers('normalizeLivePlaylistRoom');
    const normalize = vm.runInContext('normalizeLivePlaylistRoom', context);

    assert.equal(normalize('inactive', { active: false, name: 'Sunday', songIds: [] }), null);
    assert.equal(normalize('bad', { active: true, name: ' ', songIds: [] }), null);

    const room = normalize('room-1', {
        active: true,
        name: ' Sunday Worship ',
        songIds: ['song-a', 'song-a', '', 'song-b'],
        currentSongId: 'removed-song'
    });
    assert.equal(room.name, 'Sunday Worship');
    assert.deepEqual(Array.from(room.songIds), ['song-a', 'song-b']);
    assert.equal(room.currentSongId, 'song-a');
});

test('queue updates preserve order and choose a valid current song after removal', () => {
    const context = loadHelpers('buildLivePlaylistQueueUpdate');
    const updateQueue = vm.runInContext('buildLivePlaylistQueueUpdate', context);
    const room = { songIds: ['song-a', 'song-b'], currentSongId: 'song-b' };

    const added = updateQueue(room, 'add', 'song-c');
    assert.deepEqual(Array.from(added.songIds), ['song-a', 'song-b', 'song-c']);
    assert.equal(added.currentSongId, 'song-b');

    const moved = updateQueue({ songIds: added.songIds, currentSongId: added.currentSongId }, 'up', 'song-c');
    assert.deepEqual(Array.from(moved.songIds), ['song-a', 'song-c', 'song-b']);

    const removed = updateQueue(room, 'remove', 'song-b');
    assert.deepEqual(Array.from(removed.songIds), ['song-a']);
    assert.equal(removed.currentSongId, 'song-a');
});

test('importing an existing Playlist preserves order and skips duplicates or missing songs', () => {
    const context = loadHelpers('getLivePlaylistImportSongIds');
    const importSongIds = vm.runInContext('getLivePlaylistImportSongIds', context);
    const sourceIds = ['song-b', 'missing-song', 'song-a', 'song-b'];
    const imported = importSongIds(sourceIds, [{ id: 'song-a' }, { id: 'song-b' }]);

    assert.deepEqual(Array.from(imported), ['song-b', 'song-a']);
    assert.deepEqual(sourceIds, ['song-b', 'missing-song', 'song-a', 'song-b']);
});

test('Live import offers custom Playlists but not the personal Favorites collection', () => {
    const context = loadHelpers('getLivePlaylistSourceNames');
    context.playlists = {
        Favorite: ['song-a'],
        Sunday: ['song-b'],
        Invalid: 'not-a-song-list'
    };
    const getNames = vm.runInContext('getLivePlaylistSourceNames', context);

    assert.deepEqual(Array.from(getNames()), ['Sunday']);
});

test('new Live form offers Playlist import and individual song search', () => {
    const content = { innerHTML: '' };
    const title = { textContent: '' };
    const createButton = { hidden: true };
    const elements = {
        livePlaylistsContent: content,
        livePlaylistPageTitle: title,
        createLivePlaylistButton: createButton
    };
    const context = vm.createContext({
        document: { getElementById: id => elements[id] || null },
        livePlaylistCurrentRoomId: null,
        livePlaylistCreateOpen: true,
        livePlaylistCreateName: 'Sunday',
        livePlaylistCreateSongIds: [],
        livePlaylistCreateSearchQuery: '',
        livePlaylistLoading: false,
        livePlaylistLoadError: false,
        livePlaylistRooms: [],
        isLivePlaylistEditor: () => true,
        isLivePlaylistEditorOnline: () => false,
        isLivePlaylistSourcesReady: () => true,
        getLivePlaylistSourceNames: () => ['Sunday'],
        getLivePlaylistSourceOptions: () => '<option value="Sunday">Sunday</option>',
        getLivePlaylistSong: () => null,
        escapeHtml: value => String(value),
        renderLivePlaylistCreateSongResults() {},
        renderLivePlaylistCreateQueue() {}
    });
    vm.runInContext(extractFunction('renderLivePlaylistList'), context);
    vm.runInContext('renderLivePlaylistList()', context);

    assert.match(content.innerHTML, /name="roomName"/);
    assert.match(content.innerHTML, /liveCreateExistingPlaylistSelect/);
    assert.match(content.innerHTML, /data-live-action="create-import-playlist"/);
    assert.match(content.innerHTML, /data-live-create-song-search/);
    assert.match(content.innerHTML, /បន្ថែមចម្រៀង ឬ Playlist/);
});

test('creating a Live room stores selected songs and starts with the first song', async () => {
    let savedRoom = null;
    const submit = { disabled: false };
    const roomRef = {
        id: 'room-created',
        set: async room => { savedRoom = room; }
    };
    const context = vm.createContext({
        livePlaylistCreateSongIds: ['song-b', 'song-a'],
        livePlaylistCreateOpen: true,
        livePlaylistCreateName: 'Sunday',
        livePlaylistCreateSearchQuery: 'test',
        livePlaylistCurrentRoomId: null,
        livePlaylistCurrentRoom: null,
        livePlaylistSongSearchQuery: 'previous',
        songsList: [{ id: 'song-a' }, { id: 'song-b' }],
        formFixture: {
            elements: { roomName: { value: ' Sunday Worship ' } },
            querySelector: () => submit
        },
        isLivePlaylistEditor: () => true,
        getLivePlaylistImportSongIds: (ids, songs) => Array.from(new Set(ids.filter(id => songs.some(song => song.id === id)))),
        getLivePlaylistRoomCollection: () => ({ doc: () => roomRef }),
        firebase: { firestore: { FieldValue: { serverTimestamp: () => 'timestamp' } } },
        renderLivePlaylistsView() {},
        showToast() {},
        console: { error() {} }
    });
    vm.runInContext(extractAsyncFunction('createLivePlaylistRoom'), context);

    await vm.runInContext('createLivePlaylistRoom(formFixture)', context);
    assert.equal(savedRoom.name, 'Sunday Worship');
    assert.deepEqual(Array.from(savedRoom.songIds), ['song-b', 'song-a']);
    assert.equal(savedRoom.currentSongId, 'song-b');
    assert.deepEqual(Array.from(context.livePlaylistCreateSongIds), []);
    assert.equal(context.livePlaylistCreateSearchQuery, '');
    assert.equal(context.livePlaylistCurrentRoomId, 'room-created');
});

test('creating a Live queue can combine a Playlist import with individually added songs', () => {
    const context = loadHelpers(
        'getLivePlaylistImportSongIds',
        'importPlaylistIntoNewLivePlaylist',
        'addSongToNewLivePlaylist',
        'removeSongFromNewLivePlaylist'
    );
    const songs = [{ id: 'song-a' }, { id: 'song-b' }, { id: 'song-c' }];
    context.livePlaylistCreateOpen = true;
    context.livePlaylistCreateSongIds = ['song-a'];
    context.isLivePlaylistEditor = () => true;
    context.isLivePlaylistSourcesReady = () => true;
    context.document = {
        getElementById: () => ({ value: 'Sunday' })
    };
    context.playlists = { Sunday: ['song-a', 'song-b', 'missing-song'] };
    context.songsList = songs;
    context.getLivePlaylistSong = id => songs.find(song => song.id === id);
    context.renderLivePlaylistCreateSongResults = () => {};
    context.renderLivePlaylistCreateQueue = () => {};
    context.showToast = () => {};
    vm.runInContext('importPlaylistIntoNewLivePlaylist()', context);
    vm.runInContext('addSongToNewLivePlaylist("song-c")', context);
    vm.runInContext('removeSongFromNewLivePlaylist("song-a")', context);

    assert.deepEqual(Array.from(context.livePlaylistCreateSongIds), ['song-b', 'song-c']);
});

test('Editor navigation swipes wrap through the room queue', () => {
    const context = loadHelpers('buildLivePlaylistQueueUpdate');
    const updateQueue = vm.runInContext('buildLivePlaylistQueueUpdate', context);
    const room = { songIds: ['song-a', 'song-b', 'song-c'], currentSongId: 'song-b' };

    assert.equal(updateQueue(room, 'next').currentSongId, 'song-c');
    assert.equal(updateQueue(room, 'previous').currentSongId, 'song-a');
    assert.equal(updateQueue({ songIds: ['song-a'], currentSongId: 'song-a' }, 'next'), null);
});

test('Editor image swipes select the adjacent shared song', () => {
    const actions = [];
    const context = vm.createContext({
        livePlaylistSwipeStart: null,
        isLivePlaylistEditor: () => true,
        updateLivePlaylistQueue: action => actions.push(action)
    });
    vm.runInContext(extractFunction('handleLivePlaylistTouchEnd'), context);

    context.livePlaylistSwipeStart = { x: 120, y: 100 };
    vm.runInContext('handleLivePlaylistTouchEnd({ changedTouches: [{ clientX: 40, clientY: 108 }] })', context);
    context.livePlaylistSwipeStart = { x: 40, y: 100 };
    vm.runInContext('handleLivePlaylistTouchEnd({ changedTouches: [{ clientX: 130, clientY: 104 }] })', context);

    assert.deepEqual(actions, ['next', 'previous']);
});

test('joining a Live room enters the existing fullscreen viewer and restores the previous song list on close', () => {
    const classes = new Set();
    const modal = {
        classList: {
            add(...names) {
                names.forEach(name => classes.add(name));
            },
            toggle(name, enabled) {
                if (enabled) classes.add(name);
                else classes.delete(name);
            },
            remove(...names) {
                names.forEach(name => classes.delete(name));
            }
        }
    };
    const originalSongs = [{ id: 'outside-live' }];
    const songs = [
        { id: 'song-a', title: 'First', imageUrl: 'https://example.test/a.jpg' },
        { id: 'song-b', title: 'Second', imageUrl: 'https://example.test/b.jpg' }
    ];
    const room = { id: 'room-1', name: 'Sunday', songIds: ['song-a', 'song-b'], currentSongId: 'song-b' };
    let openedSongId = null;
    let managerRenderCount = 0;
    const context = vm.createContext({
        currentFilteredSongs: originalSongs,
        currentFullscreenIndex: 3,
        livePlaylistViewerActive: false,
        livePlaylistPreviousFilteredSongs: null,
        livePlaylistPreviousFullscreenIndex: null,
        liveSongImageTransitionSequence: 0,
        liveSongImageTransitionTimer: null,
        clearTimeout,
        livePlaylistCurrentRoom: room,
        isLivePlaylistEditor: () => true,
        getLivePlaylistSong: id => songs.find(song => song.id === id),
        openFullScreenModal: id => { openedSongId = id; },
        renderLivePlaylistRoom: () => { managerRenderCount++; },
        document: { getElementById: id => id === 'fullScreenModal' ? modal : null },
        roomFixture: room
    });
    vm.runInContext(
        `${extractFunction('openLivePlaylistFullscreen')}\n${extractFunction('closeLivePlaylistViewer')}`,
        context
    );

    assert.equal(vm.runInContext('openLivePlaylistFullscreen(roomFixture)', context), true);
    assert.equal(openedSongId, 'song-b');
    assert.deepEqual(Array.from(context.currentFilteredSongs, song => song.id), ['song-a', 'song-b']);
    assert.equal(context.currentFullscreenIndex, 1);
    assert.equal(classes.has('live-shared-viewer'), true);
    assert.equal(classes.has('live-shared-viewer-readonly'), false);

    assert.equal(vm.runInContext('closeLivePlaylistViewer()', context), true);
    assert.equal(context.currentFilteredSongs, originalSongs);
    assert.equal(context.currentFullscreenIndex, 3);
    assert.equal(classes.has('live-shared-viewer'), false);
    assert.equal(managerRenderCount, 1);
});

test('fullscreen swipe controls the shared song only for Editors', () => {
    const editorActions = [];
    const editor = vm.createContext({
        livePlaylistViewerActive: true,
        isLivePlaylistEditor: () => true,
        updateLivePlaylistQueue: action => editorActions.push(action)
    });
    const memberActions = [];
    const member = vm.createContext({
        livePlaylistViewerActive: true,
        isLivePlaylistEditor: () => false,
        updateLivePlaylistQueue: action => memberActions.push(action)
    });
    vm.runInContext(extractFunction('handleLivePlaylistFullscreenSlide'), editor);
    vm.runInContext(extractFunction('handleLivePlaylistFullscreenSlide'), member);

    assert.equal(vm.runInContext('handleLivePlaylistFullscreenSlide(1)', editor), true);
    assert.equal(vm.runInContext('handleLivePlaylistFullscreenSlide(-1)', member), true);
    assert.deepEqual(editorActions, ['next']);
    assert.deepEqual(memberActions, []);
});

test('fullscreen follows shared song changes without refreshing on heartbeat-only updates', () => {
    const classes = new Set(['active']);
    const modal = {
        classList: {
            contains: name => classes.has(name),
            toggle(name, enabled) {
                if (enabled) classes.add(name);
                else classes.delete(name);
            }
        }
    };
    const pageCounter = { innerText: '' };
    const songs = ['song-a', 'song-b', 'song-c'].map(id => ({ id }));
    const previousRoom = { songIds: ['song-a', 'song-b'], currentSongId: 'song-a' };
    const changedSongRoom = { songIds: ['song-a', 'song-b'], currentSongId: 'song-b' };
    const updatedQueueRoom = { songIds: ['song-a', 'song-b', 'song-c'], currentSongId: 'song-b' };
    let contentRefreshCount = 0;
    const context = vm.createContext({
        livePlaylistViewerActive: true,
        currentFilteredSongs: [],
        currentFullscreenIndex: 0,
        previousRoom,
        changedSongRoom,
        updatedQueueRoom,
        isLivePlaylistEditor: () => false,
        getLivePlaylistSong: id => songs.find(song => song.id === id),
        safeImageUrl: url => url || '',
        updateFullScreenContent: () => { contentRefreshCount++; },
        document: {
            getElementById: id => id === 'fullScreenModal' ? modal : id === 'pageCounter' ? pageCounter : null
        }
    });
    vm.runInContext(extractFunction('syncLivePlaylistFullscreen'), context);

    assert.equal(vm.runInContext('syncLivePlaylistFullscreen(changedSongRoom, previousRoom)', context), true);
    assert.equal(context.currentFullscreenIndex, 1);
    assert.equal(contentRefreshCount, 1);
    assert.equal(classes.has('live-shared-viewer-readonly'), true);

    vm.runInContext('syncLivePlaylistFullscreen(changedSongRoom, changedSongRoom)', context);
    assert.equal(contentRefreshCount, 1);

    vm.runInContext('syncLivePlaylistFullscreen(updatedQueueRoom, changedSongRoom)', context);
    assert.equal(pageCounter.innerText, '2 / 3');
    assert.equal(contentRefreshCount, 1);
});

test('fullscreen image-only updates preload the new cover without rebuilding viewer content', () => {
    const classes = new Set(['active']);
    const modal = {
        classList: {
            contains: name => classes.has(name),
            toggle(name, enabled) {
                if (enabled) classes.add(name);
                else classes.delete(name);
            }
        }
    };
    const image = { src: 'https://example.test/old.jpg', alt: 'Song' };
    const title = { textContent: '' };
    const songs = [{ id: 'song-a', title: 'Updated Song', imageUrl: 'https://example.test/new.jpg' }];
    const room = { songIds: ['song-a'], currentSongId: 'song-a' };
    let transitionUrl = null;
    let contentRefreshCount = 0;
    const context = vm.createContext({
        livePlaylistViewerActive: true,
        currentFilteredSongs: [],
        currentFullscreenIndex: 0,
        isLivePlaylistEditor: () => false,
        getLivePlaylistSong: id => songs.find(song => song.id === id),
        safeImageUrl: url => url || '',
        transitionLiveSongImage: (target, url, update) => {
            transitionUrl = url;
            update();
        },
        updateFullScreenContent: () => { contentRefreshCount++; },
        document: {
            getElementById(id) {
                if (id === 'fullScreenModal') return modal;
                if (id === 'fullScreenImg') return image;
                if (id === 'fullScreenTitle') return title;
                return null;
            }
        },
        roomFixture: room
    });
    vm.runInContext(extractFunction('syncLivePlaylistFullscreen'), context);

    vm.runInContext('syncLivePlaylistFullscreen(roomFixture, roomFixture, true, false)', context);

    assert.equal(transitionUrl, 'https://example.test/new.jpg');
    assert.equal(image.src, 'https://example.test/new.jpg');
    assert.equal(title.textContent, 'Updated Song');
    assert.equal(contentRefreshCount, 0);
});

test('Live fullscreen displays lyrics or cover images and stops the metronome', () => {
    const classes = new Set(['lyrics-mode']);
    const modal = {
        classList: {
            remove(name) { classes.delete(name); },
            toggle(name, enabled) {
                if (enabled) classes.add(name);
                else classes.delete(name);
            }
        }
    };
    const image = { style: {}, src: '', alt: '' };
    const lyrics = { style: { display: 'block' } };
    const transpose = {
        style: {},
        classList: { remove() {} }
    };
    const toolsButton = { style: {} };
    const autoScrollButton = { style: {} };
    const autoScrollPanel = { style: {} };
    const metronomePanel = { style: {} };
    const elements = {
        fullScreenModal: modal,
        fullScreenTitle: { textContent: '' },
        pageCounter: { textContent: '' },
        fullScreenImg: image,
        fullScreenLyrics: lyrics,
        transposeControls: transpose,
        toolbarToolsBtn: toolsButton,
        autoScrollToggleBtn: autoScrollButton,
        autoScrollSpeedPanel: autoScrollPanel,
        metronomePanel
    };
    let metronomeStopped = false;
    let zoomReset = false;
    const renderedLyrics = [];
    const context = vm.createContext({
        currentFilteredSongs: [{ id: 'song-a' }, { id: 'song-b' }],
        currentFullscreenIndex: 1,
        currentRotation: 15,
        isMetronomePlaying: true,
        toggleMetronomePlay: () => { metronomeStopped = true; },
        safeImageUrl: value => value || '',
        renderLyricsToHTML: value => renderedLyrics.push(value),
        resetZoomState: () => { zoomReset = true; },
        document: { getElementById: id => elements[id] || null },
        songFixture: {
            title: 'Song B',
            imageUrl: 'https://example.test/song-b.jpg',
            lyrics: 'Some lyrics that Live must not show'
        }
    });
    vm.runInContext(extractFunction('renderLivePlaylistFullscreenContent'), context);

    vm.runInContext('renderLivePlaylistFullscreenContent(songFixture)', context);

    assert.equal(classes.has('lyrics-mode'), true);
    assert.equal(image.style.display, 'none');
    assert.equal(lyrics.style.display, 'block');
    assert.equal(transpose.style.display, 'flex');
    assert.equal(toolsButton.style.display, 'flex');
    assert.equal(autoScrollButton.style.display, 'none');
    assert.equal(autoScrollPanel.style.display, 'none');
    assert.equal(metronomePanel.style.display, 'none');
    assert.equal(metronomeStopped, true);
    assert.equal(zoomReset, true);
    assert.deepEqual(renderedLyrics, ['Some lyrics that Live must not show']);

    vm.runInContext('renderLivePlaylistFullscreenContent({ title: "Image Song", imageUrl: "https://example.test/cover.jpg" })', context);

    assert.equal(classes.has('lyrics-mode'), false);
    assert.equal(image.style.display, 'block');
    assert.equal(image.src, 'https://example.test/cover.jpg');
    assert.equal(lyrics.style.display, 'none');
    assert.equal(transpose.style.display, 'none');
    assert.equal(toolsButton.style.display, 'none');
});

test('Live ignores image edits for songs outside the active room or current selection', () => {
    const room = { songIds: ['current-song', 'queued-song'], currentSongId: 'current-song' };
    let inPlaceUpdates = 0;
    let roomRenders = 0;
    let listRenders = 0;
    const context = vm.createContext({
        document: {
            getElementById: () => ({ classList: { contains: () => true } })
        },
        livePlaylistOpenViewerOnJoin: false,
        livePlaylistCurrentRoom: room,
        livePlaylistViewerActive: false,
        updateLivePlaylistRoomInPlace: () => { inPlaceUpdates++; },
        renderLivePlaylistRoom: () => { roomRenders++; },
        renderLivePlaylistList: () => { listRenders++; }
    });
    vm.runInContext(extractFunction('refreshLivePlaylistSourceData'), context);

    vm.runInContext('refreshLivePlaylistSourceData([], ["unrelated-song"])', context);
    vm.runInContext('refreshLivePlaylistSourceData([], ["queued-song"])', context);
    vm.runInContext('refreshLivePlaylistSourceData([], ["current-song"])', context);

    assert.equal(inPlaceUpdates, 1);
    assert.equal(roomRenders, 0);
    assert.equal(listRenders, 0);
});

test('Live room song changes update the current slide without rebuilding the panel', () => {
    const songA = { id: 'song-a', title: 'First', imageUrl: 'https://example.test/a.jpg' };
    const songB = { id: 'song-b', title: 'Second', imageUrl: 'https://example.test/b.jpg' };
    const classes = new Set();
    const image = {
        dataset: { liveImageUrl: songA.imageUrl },
        classList: {
            add: name => classes.add(name),
            remove: name => classes.delete(name)
        },
        matches: selector => selector === 'img',
        isConnected: true,
        src: songA.imageUrl,
        alt: songA.title
    };
    const title = { textContent: songA.title };
    const counter = { textContent: '1 / 2' };
    const slide = {
        querySelector(selector) {
            if (selector === '.live-slide-title') return title;
            if (selector === '.live-slide-controls > span') return counter;
            if (selector === '[data-live-shared-image], .live-room-empty') return image;
            return null;
        }
    };
    const cards = [
        { dataset: { liveQueueSongId: 'song-a' }, classList: { toggle(name, value) { this.current = value; } } },
        { dataset: { liveQueueSongId: 'song-b' }, classList: { toggle(name, value) { this.current = value; } } }
    ];
    const panel = {
        dataset: {
            liveRoomId: 'room-1',
            liveQueueKey: JSON.stringify(['song-a', 'song-b']),
            liveCurrentSongId: 'song-a'
        },
        querySelector: selector => selector === '.live-shared-slide' ? slide : null,
        querySelectorAll: () => cards
    };
    let transitionUrl = null;
    let presenceRefreshCount = 0;
    const context = vm.createContext({
        document: {
            getElementById: () => ({ querySelector: () => panel })
        },
        roomFixture: {
            id: 'room-1',
            songIds: ['song-a', 'song-b'],
            currentSongId: 'song-b'
        },
        isLivePlaylistEditor: () => false,
        getLivePlaylistSong: id => [songA, songB].find(song => song.id === id),
        safeImageUrl: url => url,
        transitionLiveSongImage: (target, url, update) => {
            transitionUrl = url;
            update();
        },
        updateLivePlaylistPresenceLabel: () => { presenceRefreshCount++; }
    });
    vm.runInContext(extractFunction('updateLivePlaylistRoomInPlace'), context);

    assert.equal(vm.runInContext('updateLivePlaylistRoomInPlace(roomFixture)', context), true);
    assert.equal(title.textContent, 'Second');
    assert.equal(counter.textContent, '2 / 2');
    assert.equal(transitionUrl, songB.imageUrl);
    assert.equal(image.src, songB.imageUrl);
    assert.equal(cards[0].classList.current, false);
    assert.equal(cards[1].classList.current, true);
    assert.equal(panel.dataset.liveCurrentSongId, 'song-b');
    assert.equal(presenceRefreshCount, 1);
});

test('Live room shares the song image and reserves navigation controls for Editors', () => {
    function renderRoom(isEditor) {
        const content = { innerHTML: '', contains: () => false, querySelector: () => null };
        const title = { textContent: '' };
        const createButton = { hidden: false };
        const elements = {
            livePlaylistsContent: content,
            livePlaylistPageTitle: title,
            createLivePlaylistButton: createButton
        };
        const songs = [
            { id: 'song-a', title: 'First Song', imageUrl: 'https://example.test/song-a.jpg' },
            { id: 'song-b', title: 'Second Song', imageUrl: 'https://example.test/song-b.jpg' }
        ];
        const room = {
            id: 'room-1',
            name: 'Sunday',
            songIds: ['song-a', 'song-b'],
            currentSongId: 'song-a'
        };
        const context = vm.createContext({
            document: {
                activeElement: null,
                getElementById(id) {
                    return elements[id] || null;
                }
            },
            isLivePlaylistEditor: () => isEditor,
            isLivePlaylistSourcesReady: () => true,
            getLivePlaylistSourceNames: () => [],
            getLivePlaylistSourceOptions: () => '<option value="">Choose</option>',
            getLivePlaylistSong: id => songs.find(song => song.id === id),
            safeImageUrl: value => value,
            escapeHtml: value => String(value),
            updateLivePlaylistPresenceLabel() {},
            startLivePlaylistPresenceRefresh() {},
            renderLivePlaylistSongSearchResults() {},
            roomFixture: room,
            livePlaylistSongSearchQuery: '',
            livePlaylistSourceToolsOpen: false,
            livePlaylistMoreActionsOpen: false
        });
        vm.runInContext(extractFunction('renderLivePlaylistRoom'), context);
        vm.runInContext('renderLivePlaylistRoom(roomFixture)', context);
        return content.innerHTML;
    }

    const editorMarkup = renderRoom(true);
    assert.match(editorMarkup, /data-live-shared-image/);
    assert.match(editorMarkup, /data-live-action="next-song"/);
    assert.match(editorMarkup, /data-live-action="replace-from-playlist"/);
    assert.match(editorMarkup, /data-live-source-tools/);
    assert.match(editorMarkup, /បន្ថែម ឬកែសម្រួលបទ/);
    assert.match(editorMarkup, /data-live-action="end-room"/);
    assert.doesNotMatch(editorMarkup, /data-live-action="back-to-rooms"/);
    assert.doesNotMatch(editorMarkup, /data-live-action="play/);

    const memberMarkup = renderRoom(false);
    assert.match(memberMarkup, /data-live-shared-image/);
    assert.doesNotMatch(memberMarkup, /data-live-action="next-song"/);
    assert.doesNotMatch(memberMarkup, /replace-from-playlist/);
    assert.doesNotMatch(memberMarkup, /data-live-action="play/);
});

test('empty Live room keeps song setup collapsed and hides unusable controls', () => {
    const content = { innerHTML: '', contains: () => false, querySelector: () => null };
    const elements = {
        livePlaylistsContent: content,
        livePlaylistPageTitle: { textContent: '' },
        createLivePlaylistButton: { hidden: false }
    };
    const context = vm.createContext({
        document: {
            activeElement: null,
            getElementById: id => elements[id] || null
        },
        isLivePlaylistEditor: () => true,
        isLivePlaylistSourcesReady: () => true,
        getLivePlaylistSourceNames: () => [],
        getLivePlaylistSourceOptions: () => '<option value="">Choose</option>',
        getLivePlaylistSong: () => null,
        safeImageUrl: value => value,
        escapeHtml: value => String(value),
        updateLivePlaylistPresenceLabel() {},
        startLivePlaylistPresenceRefresh() {},
        renderLivePlaylistSongSearchResults() {},
        roomFixture: { id: 'room-1', name: 'Sunday', songIds: [], currentSongId: null },
        livePlaylistSongSearchQuery: '',
        livePlaylistSourceToolsOpen: false,
        livePlaylistMoreActionsOpen: false
    });
    vm.runInContext(extractFunction('renderLivePlaylistRoom'), context);
    vm.runInContext('renderLivePlaylistRoom(roomFixture)', context);

    assert.match(content.innerHTML, /data-live-source-tools(?! open)/);
    assert.doesNotMatch(content.innerHTML, /data-live-action="previous-song"/);
    assert.doesNotMatch(content.innerHTML, /data-live-action="next-song"/);
    assert.doesNotMatch(content.innerHTML, /data-live-action="open-fullscreen"/);
});

test('Live header back returns Editors to rooms and other viewers to Playlists', () => {
    let editorReturnedToRooms = false;
    let viewerDestination = null;
    const editorContext = vm.createContext({
        livePlaylistCurrentRoomId: 'room-1',
        isLivePlaylistEditor: () => true,
        returnToLivePlaylistList: () => { editorReturnedToRooms = true; },
        switchTab() { this.switchedTab = true; }
    });
    const viewerContext = vm.createContext({
        livePlaylistCurrentRoomId: null,
        isLivePlaylistEditor: () => false,
        returnToLivePlaylistList() { this.returnedToRooms = true; },
        switchTab: tab => { viewerDestination = tab; }
    });
    vm.runInContext(extractFunction('handleLivePlaylistHeaderBack'), editorContext);
    vm.runInContext(extractFunction('handleLivePlaylistHeaderBack'), viewerContext);

    vm.runInContext('handleLivePlaylistHeaderBack()', editorContext);
    vm.runInContext('handleLivePlaylistHeaderBack()', viewerContext);
    assert.equal(editorReturnedToRooms, true);
    assert.equal(viewerDestination, 'playlists');
});

test('Live header keeps the create button on the upper-right like the Playlist header', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
    const liveHeaderRule = css.match(/\.live-playlists-header\s*\{[^}]*\}/s);

    assert.ok(liveHeaderRule, 'Missing Live Playlist header styles');
    assert.match(liveHeaderRule[0], /display:\s*flex/);
    assert.match(liveHeaderRule[0], /align-items:\s*center/);
    assert.match(liveHeaderRule[0], /justify-content:\s*space-between/);
});

test('mobile Live toolbar keeps the overflow menu aligned to the right', () => {
    const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');

    assert.match(css, /@media \(max-width:\s*430px\)[\s\S]*?\.live-room-toolbar\s*\{\s*justify-content:\s*flex-end;/);
    assert.match(css, /\.live-room-toolbar\s*>\s*\.live-action-button\s*\{\s*flex:\s*1\s+1\s+auto;/);
});

test('editor presence expires after the heartbeat threshold', () => {
    const context = loadHelpers('isLivePlaylistEditorOnline');
    const isOnline = vm.runInContext('isLivePlaylistEditorOnline', context);
    const now = 1700000000000;

    assert.equal(isOnline({ toMillis: () => now - 60000 }, now), true);
    assert.equal(isOnline({ toMillis: () => now - 180000 }, now), false);
    assert.equal(isOnline(null, now), false);
});

test('Live room path remains publicly readable and editor/admin writable by Firestore rules', () => {
    const rules = fs.readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8');
    assert.match(rules, /match\s+\/public_settings\/\{document=\*\*\}\s*\{\s*allow read:\s*if true;\s*allow write:\s*if canEdit\(\);/);
});
