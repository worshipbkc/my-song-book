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
        fillRect(x, y, width, height) {
            headerBackgrounds.push({ color: this.fillStyle, x, y, width, height });
        },
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {},
        measureText(text) {
            return { width: Array.from(String(text)).length * 10 };
        },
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
    assert.equal(headerBackgrounds[0].color, '#f1f5f9');
    assert.equal(headerBackgrounds[0].x, 0);
    assert.equal(headerBackgrounds[0].width, 1080);
    assert.equal(drawnText[0].x, 54);
    assert.equal(drawnText[1].x, 1026);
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

test('PDF preflight counts lyric pages without rendering them', async () => {
    let renderedPageCount = 0;
    const canvasContext = {
        fillRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        stroke() {},
        fillText() {},
        measureText(text) {
            return { width: Array.from(String(text)).length * 10 };
        }
    };
    const originalCreateElement = context.document.createElement;
    const originalSetTimeout = context.window.setTimeout;
    const originalSafeImageUrl = context.safeImageUrl;
    context.document.createElement = () => ({
        width: 0,
        height: 0,
        getContext: () => canvasContext,
        toDataURL() {
            renderedPageCount++;
            return 'data:image/jpeg;base64,';
        }
    });

    context.window.setTimeout = callback => setTimeout(callback, 0);
    context.safeImageUrl = imageUrl => imageUrl || '';

    const song = {
        id: 'long-song',
        title: 'Long song',
        artist: 'Test artist',
        songKey: 'C',
        lyrics: Array.from({ length: 120 }, (_, index) => `Lyric line ${index + 1}`).join('\n')
    };
    const songSource = JSON.stringify(song);

    try {
        const pageCount = await vm.runInContext(
            `getSongPdfPageCount(${songSource}, '27-12-26', 'musician')`,
            context
        );
        assert.ok(pageCount > 1);
        assert.equal(renderedPageCount, 0);

        const pages = await vm.runInContext(
            `generateLyricsImages(${songSource}, 'musician', '27-12-26', { forPdf: true })`,
            context
        );
        assert.equal(pages.length, pageCount);
        assert.equal(renderedPageCount, pageCount);
    } finally {
        context.document.createElement = originalCreateElement;
        context.window.setTimeout = originalSetTimeout;
        context.safeImageUrl = originalSafeImageUrl;
    }
});

test('PDF sharing supports downloads and delayed native sharing', async () => {
    const originals = {
        createElement: context.document.createElement,
        body: context.document.body,
        fonts: context.document.fonts,
        console: context.console,
        jspdf: context.window.jspdf,
        setTimeout: context.window.setTimeout,
        navigator: context.navigator,
        url: context.URL,
        blob: context.Blob,
        file: context.File,
        image: context.Image,
        safeImageUrl: context.safeImageUrl,
        showToast: context.showToast,
        showCustomConfirm: context.showCustomConfirm,
        currentFilterType: context.currentFilterType,
        playlists: context.playlists,
        songsList: context.songsList
    };
    let addedImages = 0;
    let downloadedFile = false;
    let downloadCount = 0;
    let shareConfirmation;
    const sharedFiles = [];
    const toastMessages = [];
    const imageQualities = [];
    const canvasSizes = [];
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
        drawImage() {},
        measureText(text) {
            return { width: Array.from(String(text)).length * 10 };
        },
        fillText() {}
    };
    class FakePdf {
        setDisplayMode() {}
        setProperties() {}
        addPage() {}
        addImage() {
            addedImages++;
        }
        output() {
            return new Blob(['pdf'], { type: 'application/pdf' });
        }
    }
    class FakeImage {
        constructor() {
            this.width = 5000;
            this.height = 7000;
        }
        set src(value) {
            this._src = value;
            queueMicrotask(() => this.onload());
        }
    }

    context.document.createElement = tag => {
        if (tag === 'canvas') {
            return {
                width: 0,
                height: 0,
                getContext: () => canvasContext,
                toDataURL(format, quality) {
                    canvasSizes.push([this.width, this.height]);
                    imageQualities.push(quality);
                    return 'data:image/jpeg;base64,';
                }
            };
        }
        return {
            click() {
                downloadedFile = true;
                downloadCount++;
            }
        };
    };
    context.document.body = { appendChild() {}, removeChild() {} };
    context.document.fonts = { ready: Promise.resolve() };
    context.console = { error() {} };
    context.window.jspdf = { jsPDF: FakePdf };
    context.window.setTimeout = (callback, delay) => {
        if (delay === 0) queueMicrotask(callback);
        return 0;
    };
    context.navigator = { canShare: () => false };
    context.URL = { createObjectURL: () => 'blob:pdf', revokeObjectURL() {} };
    context.Blob = Blob;
    context.File = class FakeFile {
        constructor(parts, name, options) {
            this.parts = parts;
            this.name = name;
            this.type = options.type;
        }
    };
    context.Image = FakeImage;
    context.safeImageUrl = imageUrl => imageUrl || '';
    context.showToast = message => toastMessages.push(message);
    context.currentFilterType = 'PLAYLIST';
    context.playlists = { '27-12-26': ['song-1'] };
    context.songsList = [{
        id: 'song-1',
        title: 'Test song',
        artist: 'Test artist',
        songKey: 'C',
        imageUrl: 'data:image/png;base64,AAAA'
    }];

    try {
        await vm.runInContext("sharePlaylistAsPDF('27-12-26')", context);
        assert.equal(addedImages, 3);
        assert.equal(downloadedFile, true);
        assert.ok(toastMessages.some(message => message.includes('បានទាញយកជា PDF')));

        context.navigator = {
            canShare: () => true,
            userActivation: { isActive: false },
            share: data => {
                sharedFiles.push(data.files[0]);
                return Promise.resolve();
            }
        };
        context.showCustomConfirm = (title, message, onConfirm) => {
            shareConfirmation = { title, message, onConfirm };
        };
        await vm.runInContext("sharePlaylistAsPDF('27-12-26')", context);

        assert.equal(sharedFiles.length, 0);
        assert.equal(shareConfirmation.title, 'PDF រួចរាល់');
        assert.match(shareConfirmation.message, /ចុចយល់ព្រម/);
        shareConfirmation.onConfirm();
        assert.equal(sharedFiles.length, 1);
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.ok(toastMessages.some(message => message.includes('បាន Share Playlist ជា PDF')));

        context.navigator.share = () => Promise.reject(new Error('Share failed'));
        await vm.runInContext("sharePlaylistAsPDF('27-12-26')", context);
        shareConfirmation.onConfirm();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(downloadCount, 2);

        context.navigator.share = () => Promise.reject(Object.assign(new Error('Share cancelled'), {
            name: 'AbortError'
        }));
        await vm.runInContext("sharePlaylistAsPDF('27-12-26')", context);
        const toastCountBeforeCancel = toastMessages.length;
        shareConfirmation.onConfirm();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.equal(downloadCount, 2);
        assert.equal(toastMessages.length, toastCountBeforeCancel);
    } finally {
        context.document.createElement = originals.createElement;
        context.document.body = originals.body;
        context.document.fonts = originals.fonts;
        context.console = originals.console;
        context.window.jspdf = originals.jspdf;
        context.window.setTimeout = originals.setTimeout;
        context.navigator = originals.navigator;
        context.URL = originals.url;
        context.Blob = originals.blob;
        context.File = originals.file;
        context.Image = originals.image;
        context.safeImageUrl = originals.safeImageUrl;
        context.showToast = originals.showToast;
        context.showCustomConfirm = originals.showCustomConfirm;
        context.currentFilterType = originals.currentFilterType;
        context.playlists = originals.playlists;
        context.songsList = originals.songsList;
    }

    assert.equal(addedImages, 12);
    assert.equal(downloadedFile, true);
    assert.equal(vm.runInContext('isPlaylistPdfGenerationInProgress', context), false);
    assert.ok(canvasSizes.some(([width, height]) => width === 1080 && height < 1527));
    assert.ok(imageQualities.includes(0.8));
});
