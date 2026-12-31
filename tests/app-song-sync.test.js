const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
    path.join(__dirname, '..', 'app.js'),
    'utf8'
).replace(/\r\n/g, '\n');

function extractFunction(name) {
    const ordinaryStart = source.indexOf(`function ${name}(`);
    const asyncStart = source.indexOf(`async function ${name}(`);
    const start = asyncStart !== -1 && (ordinaryStart === -1 || asyncStart < ordinaryStart)
        ? asyncStart
        : ordinaryStart;
    assert.notEqual(start, -1, `Could not find ${name}`);
    const end = source.indexOf('\n}\n', start);
    assert.notEqual(end, -1, `Could not find the end of ${name}`);
    return source.slice(start, end + 2);
}

test('fullscreen content routes Live viewers to the lyrics and image renderer', () => {
    const song = { id: 'song-current', title: 'Song' };
    let renderedSong = null;
    const context = vm.createContext({
        currentFilteredSongs: [song],
        currentFullscreenIndex: 0,
        livePlaylistViewerActive: true,
        renderLivePlaylistFullscreenContent: currentSong => { renderedSong = currentSong; }
    });
    vm.runInContext(extractFunction('updateFullScreenContent'), context);

    vm.runInContext('updateFullScreenContent()', context);

    assert.equal(renderedSong, song);
});

test('song image edits sync one IndexedDB record and target only that Live image', () => {
    let snapshotListener = null;
    let indexedDBChanges = null;
    let liveRefresh = null;
    const existingSong = {
        id: 'song-current',
        title: 'Song',
        artist: 'Singer',
        songKey: 'C',
        lyrics: '',
        imageUrl: 'https://example.test/old.jpg',
        createdAt: 1,
        updatedAt: 1
    };
    const context = vm.createContext({
        db: {
            collection: () => ({
                onSnapshot(options, listener) {
                    snapshotListener = listener;
                    return () => {};
                }
            })
        },
        songsListenerUnsubscribe: null,
        songsList: [existingSong],
        normalizeFirestoreTimestamp: value => value,
        compareSongsByCreatedAtDescending: () => 0,
        firestoreReachable: false,
        songsLoadError: false,
        document: {
            getElementById: () => ({ classList: { contains: () => false } })
        },
        updateTotalSongCount() {},
        applySongChangesToIndexedDB: changes => { indexedDBChanges = changes; },
        checkNewSongsNotification() {
            assert.fail('An image edit should not update song-count notifications');
        },
        refreshLivePlaylistSourceData: (...args) => { liveRefresh = args; },
        updateDesktopSidebarCounts() {},
        console
    });
    vm.runInContext(extractFunction('listenToSongsChanges'), context);

    vm.runInContext('listenToSongsChanges()', context);
    snapshotListener({
        metadata: { fromCache: true },
        docChanges: () => [{
            type: 'modified',
            doc: {
                id: 'song-current',
                data: () => ({
                    ...existingSong,
                    imageUrl: 'https://example.test/new.jpg',
                    updatedAt: 2
                })
            }
        }]
    });

    assert.equal(indexedDBChanges.length, 1);
    assert.equal(indexedDBChanges[0].type, 'put');
    assert.equal(indexedDBChanges[0].song.id, 'song-current');
    assert.deepEqual(Array.from(liveRefresh[0]), []);
    assert.deepEqual(Array.from(liveRefresh[1]), ['song-current']);
});

test('playlist cloud sync replaces the map so deleted playlist keys are removed', async () => {
    let write = null;
    const context = vm.createContext({
        currentUser: { uid: 'user-1' },
        playlists: { Remaining: ['song-1'] },
        db: {
            collection: name => {
                assert.equal(name, 'users');
                return {
                    doc: userId => {
                        assert.equal(userId, 'user-1');
                        return {
                            set: async (data, options) => {
                                write = { data, options };
                            }
                        };
                    }
                };
            }
        },
        console
    });
    vm.runInContext(extractFunction('syncPlaylistsToCloud'), context);

    const synced = await vm.runInContext('syncPlaylistsToCloud()', context);

    assert.equal(synced, true);
    assert.deepEqual(Object.keys(write.data.playlists), ['Remaining']);
    assert.deepEqual(Array.from(write.options.mergeFields), ['playlists']);
});

test('playlist deletion reports when its cloud sync fails', async () => {
    let confirmAction = null;
    const messages = [];
    const context = vm.createContext({
        currentUser: { uid: 'user-1' },
        playlists: { Old: ['song-1'], Remaining: ['song-2'] },
        showCustomConfirm(title, message, callback) {
            confirmAction = callback;
        },
        writeStoredJson(key, value) {
            assert.equal(key, 'user_playlists');
            assert.equal(Object.hasOwn(value, 'Old'), false);
            return true;
        },
        syncPlaylistsToCloud: async () => false,
        renderPlaylistsView() {},
        showToast(...args) {
            messages.push(args);
        }
    });
    vm.runInContext(extractFunction('deletePlaylist'), context);

    vm.runInContext('deletePlaylist({ stopPropagation() {} }, "Old")', context);
    await confirmAction();

    assert.equal(context.playlists.Old, undefined);
    assert.equal(messages[0][1], 'success');
    assert.equal(messages[1][1], 'warning');
    assert.match(messages[1][0], /Cloud/);
});
