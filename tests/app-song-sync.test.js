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
    const start = source.indexOf(`function ${name}(`);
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
