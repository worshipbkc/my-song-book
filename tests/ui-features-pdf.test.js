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

test('PDF headers place the church and app title on opposite sides without the app label', () => {
    const drawnText = [];
    const headerBackgrounds = [];
    context.pdfDrawingContext = {
        fillRect() {
            headerBackgrounds.push(this.fillStyle);
        },
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {},
        fillText(text, x, y) {
            drawnText.push({ text, x, y, align: this.textAlign, color: this.fillStyle });
        }
    };

    vm.runInContext(`
        drawPlaylistShareHeader(pdfDrawingContext, 1080, 56, 'musician', '27-12-26', true);
        drawPlaylistShareHeader(pdfDrawingContext, 1080, 56, 'musician', '27-12-26');
        drawPlaylistPdfFooter(
            pdfDrawingContext,
            { width: 1080, height: 1527 },
            getPlaylistPdfColors('musician'),
            2,
            5,
            '27-12-26'
        );
    `, context);

    assert.equal(drawnText[0].text, '🎶 ក្រុមជំនុំរស្មីវិជ្ជាថ្មី');
    assert.equal(drawnText[0].align, 'left');
    assert.equal(drawnText[0].color, '#64748b');
    assert.equal(drawnText[1].text, 'ចម្រៀងសរសើរដំកើងព្រះ');
    assert.equal(drawnText[1].align, 'right');
    assert.equal(drawnText[1].color, '#64748b');
    assert.doesNotMatch(drawnText[1].text, /Playlist|App/);
    assert.equal(headerBackgrounds[0], '#f1f5f9');
    assert.equal(drawnText[2].text, '📅 Playlist: 27-12-26  |  App ចម្រៀងសរសើរដំកើងព្រះ');
    assert.equal(drawnText[3].text, '27-12-26');
    assert.equal(drawnText[3].align, 'left');
});

test('PDF cover and contents pages omit the song-page header', () => {
    const headerCalls = [];
    const drawnText = [];
    const canvasContext = {
        fillRect() {},
        createLinearGradient() {
            return { addColorStop() {} };
        },
        save() {},
        beginPath() {},
        arc() {},
        clip() {},
        stroke() {},
        moveTo() {},
        lineTo() {},
        ellipse() {},
        fill() {},
        closePath() {},
        restore() {},
        measureText(text) {
            return { width: Array.from(String(text)).length * 10 };
        },
        fillText(text, x, y) {
            drawnText.push({ text, x, y });
        }
    };
    const originalCreateElement = context.document.createElement;
    const originalHeader = context.drawPlaylistShareHeader;
    context.document.createElement = () => ({
        width: 0,
        height: 0,
        getContext: () => canvasContext,
        toDataURL: () => 'data:image/jpeg;base64,'
    });
    context.drawPlaylistShareHeader = (...args) => headerCalls.push(args);

    try {
        vm.runInContext(`
            const pageSize = getPlaylistPdfPageSize('musician');
            createPlaylistPdfCoverPage('27-12-26', 1, 'musician', pageSize, 3);
            createPlaylistPdfContentsPage('27-12-26', [], 0, 1, pageSize, 'musician', 2, 3);
        `, context);
    } finally {
        context.document.createElement = originalCreateElement;
        context.drawPlaylistShareHeader = originalHeader;
    }

    assert.equal(headerCalls.length, 0);
    assert.ok(drawnText.some(item => item.text === 'មាតិកាបទចម្រៀង'));
    assert.ok(drawnText.some(item => item.text === '27-12-26'));
});

test('ready PDF sharing invokes the native share API from its own action', async () => {
    const calls = [];
    const messages = [];
    const file = { name: 'playlist.pdf' };
    context.testPdf = {
        blob: {},
        file,
        playlistName: 'Playlist',
        notice: ''
    };
    vm.runInContext('pendingPlaylistPdf = testPdf', context);
    context.navigator = {
        canShare: ({ files }) => files[0] === file,
        share: options => {
            calls.push(options);
            return Promise.resolve();
        }
    };
    context.closeModal = modalId => calls.push({ closed: modalId });
    context.showToast = (...args) => messages.push(args);

    const sharePromise = context.shareReadyPlaylistPdf();
    assert.equal(calls[0].files[0], file);
    await sharePromise;

    assert.equal(calls[1].closed, 'sharePlaylistPdfReadyModal');
    assert.equal(vm.runInContext('pendingPlaylistPdf', context), null);
    assert.equal(messages[0][1], 'success');
});

test('failed native sharing keeps the PDF ready for download', async () => {
    const messages = [];
    const file = { name: 'playlist.pdf' };
    context.testPdf = {
        blob: {},
        file,
        playlistName: 'Playlist',
        notice: ''
    };
    vm.runInContext('pendingPlaylistPdf = testPdf', context);
    context.navigator = {
        canShare: () => true,
        share: () => Promise.reject(new Error('Share failed'))
    };
    context.showToast = (...args) => messages.push(args);
    context.console = { error() {} };

    await context.shareReadyPlaylistPdf();

    assert.equal(vm.runInContext('pendingPlaylistPdf.file', context), file);
    assert.equal(messages[0][1], 'warning');
});
