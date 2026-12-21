const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'ui-features.js'), 'utf8');
const context = vm.createContext({
    document: { addEventListener() {} },
    window: {},
    console
});
vm.runInContext(source, context);

test('landscape source images use landscape PDF pages', () => {
    const pageSize = vm.runInContext(
        'getPlaylistPdfImagePageSize(getPlaylistPdfPageSize("musician"), 1600, 900)',
        context
    );

    assert.equal(pageSize.orientation, 'landscape');
    assert.equal(pageSize.width, 1527);
    assert.equal(pageSize.height, 1080);
});

test('portrait source images keep the requested PDF orientation', () => {
    const pageSize = vm.runInContext(
        'getPlaylistPdfImagePageSize(getPlaylistPdfPageSize("musician"), 900, 1200)',
        context
    );

    assert.equal(pageSize.orientation, 'portrait');
    assert.equal(pageSize.width, 1080);
    assert.equal(pageSize.height, 1527);
});

test('two-column exports keep landscape pages for portrait source images', () => {
    const pageSize = vm.runInContext(
        'getPlaylistPdfImagePageSize(getPlaylistPdfPageSize("twocol"), 900, 1200)',
        context
    );

    assert.equal(pageSize.orientation, 'landscape');
    assert.equal(pageSize.width, 1527);
    assert.equal(pageSize.height, 1080);
});

test('long playlist titles without spaces wrap within the available width', () => {
    const lines = vm.runInContext(
        'wrapCanvasText({ measureText: text => ({ width: Array.from(text).length }) }, "LongPlaylistTitle", 5)',
        context
    );

    assert.deepEqual(Array.from(lines), ['LongP', 'layli', 'stTit', 'le']);
    assert.ok(lines.every(line => Array.from(line).length <= 5));
});

test('Khmer title text is placed before English and numeric text', () => {
    const parts = vm.runInContext(
        'splitPlaylistTitleByScript("ចម្រៀងសរសើរChristmas 20/12/2026")',
        context
    );

    assert.deepEqual(Array.from(parts), ['ចម្រៀងសរសើរ', 'Christmas 20/12/2026']);
});
