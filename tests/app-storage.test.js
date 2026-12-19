const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const storageSource = fs.readFileSync(
    path.join(__dirname, '..', 'app-storage.js'),
    'utf8'
);

function createStorageContext(initialValues = {}, options = {}) {
    const values = new Map(Object.entries(initialValues));
    const warnings = [];
    const errors = [];
    const toasts = [];
    const context = vm.createContext({
        localStorage: {
            getItem(key) {
                return values.has(key) ? values.get(key) : null;
            },
            setItem(key, value) {
                if (options.failWrites) throw new Error('Storage quota exceeded');
                values.set(key, String(value));
            }
        },
        console: {
            warn(...args) {
                warnings.push(args);
            },
            error(...args) {
                errors.push(args);
            }
        },
        showToast(...args) {
            toasts.push(args);
        }
    });
    vm.runInContext(storageSource, context);
    return { context, values, warnings, errors, toasts };
}

test('malformed stored JSON returns fallback and records a warning', () => {
    const { context, warnings } = createStorageContext({ playlists: '{broken' });
    const result = vm.runInContext(
        'JSON.stringify(readStoredJson("playlists", {}, isStoredPlaylistMap))',
        context
    );

    assert.equal(result, '{}');
    assert.equal(warnings.length, 1);
});

test('stored values with the wrong shape are rejected', () => {
    const { context } = createStorageContext({
        playlists: JSON.stringify({ Favorites: 'not-an-array' }),
        history: JSON.stringify(['song-1', 42])
    });
    const result = vm.runInContext(
        'JSON.stringify({ playlists: readStoredJson("playlists", {}, isStoredPlaylistMap), history: readStoredJson("history", [], isStoredStringArray) })',
        context
    );

    assert.equal(result, '{"playlists":{},"history":[]}');
});

test('valid playlist data is accepted but prototype-sensitive keys are rejected', () => {
    const { context } = createStorageContext();
    const valid = vm.runInContext(
        'isStoredPlaylistMap({ Worship: ["song-1"], Favorite: [] })',
        context
    );
    const unsafe = vm.runInContext(
        'isStoredPlaylistMap(JSON.parse(\'{"__proto__": []}\'))',
        context
    );

    assert.equal(valid, true);
    assert.equal(unsafe, false);
});

test('write failures are logged and surfaced to the user', () => {
    const { context, errors, toasts } = createStorageContext({}, { failWrites: true });
    const saved = vm.runInContext('writeStoredJson("playlists", {})', context);

    assert.equal(saved, false);
    assert.equal(errors.length, 1);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0][1], 'warning');
});
