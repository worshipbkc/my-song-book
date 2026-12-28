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
