const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const adminSource = fs.readFileSync(path.join(__dirname, '..', 'admin.js'), 'utf8');

function createAdminContext(existingSongs, elements) {
    const calls = [];
    const toasts = [];
    const db = {
        collection(name) {
            assert.equal(name, 'songs');
            return {
                where(field, operator, value) {
                    calls.push(['where', field, operator, value]);
                    return {
                        get: async () => ({
                            docs: existingSongs
                                .filter(song => song.album === value)
                                .map(song => ({ id: song.id, data: () => song }))
                        })
                    };
                },
                add: async () => calls.push(['add']),
                doc(id) {
                    return { update: async () => calls.push(['update', id]) };
                }
            };
        },
        batch() {
            calls.push(['batch']);
            return { set() {}, commit: async () => {} };
        }
    };
    const context = vm.createContext({
        db,
        document: { getElementById: id => elements[id] || null },
        isEditor: true,
        songsList: existingSongs,
        selectedImageFile: '',
        selectedEditImageFile: '',
        batchImagesArray: [],
        firebase: { firestore: { FieldValue: { serverTimestamp: () => 'server-time' } } },
        closeModal() {},
        removeSelectedImage() {},
        showToast: (...args) => toasts.push(args),
        console
    });
    vm.runInContext(adminSource, context);
    return { context, calls, toasts };
}

test('duplicate song titles are normalized and scoped to one album', async () => {
    const { context } = createAdminContext([
        { id: 'song-1', album: 'Worship', title: '  Jesus   Is Lord ' },
        { id: 'song-2', album: 'Other Album', title: 'Amazing Grace' }
    ], {});

    const duplicates = await vm.runInContext(
        'findDuplicateSongTitles("Worship", ["JESUS is lord", "Amazing Grace", "New Song", " new   song "])',
        context
    );

    assert.equal(JSON.stringify(Array.from(duplicates)), '["JESUS is lord"," new   song "]');
});

test('adding a duplicate song is stopped before upload or Firestore write', async () => {
    const elements = {
        songAlbumSelect: { value: 'Worship' },
        songTitle: { value: 'jesus is lord' },
        songArtist: { value: '' },
        songKey: { value: '' },
        songMediaUrl: { value: '' },
        songImageUrlDirect: { value: '' },
        songLyricsInput: { value: 'lyrics' },
        saveBtn: { disabled: false, innerText: 'រក្សាទុក' }
    };
    const { context, calls, toasts } = createAdminContext([
        { id: 'song-1', album: 'Worship', title: 'Jesus Is Lord' }
    ], elements);
    let uploadCount = 0;
    context.selectedImageFile = 'image-data';
    context.uploadToCloudinary = async () => {
        uploadCount += 1;
        return 'https://example.test/image.jpg';
    };

    await vm.runInContext('handleAddSong({ preventDefault() {} })', context);

    assert.equal(calls.some(([type]) => type === 'add'), false);
    assert.equal(uploadCount, 0);
    assert.equal(toasts[0][1], 'warning');
    assert.equal(elements.saveBtn.disabled, false);
});

test('adding a blank title is rejected before the duplicate lookup', async () => {
    const elements = {
        songAlbumSelect: { value: 'Worship' },
        songTitle: { value: '   ' },
        songArtist: { value: '' },
        songKey: { value: '' },
        songMediaUrl: { value: '' },
        songImageUrlDirect: { value: '' },
        songLyricsInput: { value: 'lyrics' },
        saveBtn: { disabled: false, innerText: 'រក្សាទុក' }
    };
    const { context, calls, toasts } = createAdminContext([], elements);

    await vm.runInContext('handleAddSong({ preventDefault() {} })', context);

    assert.equal(calls.length, 0);
    assert.equal(toasts[0][1], 'warning');
});

test('batch import rejects duplicate filenames before uploading or committing', async () => {
    const elements = {
        batchAlbumSelect: { value: 'Worship' },
        batchArtist: { value: '' },
        batchSaveBtn: { disabled: false, innerText: 'បញ្ចូលទាំងអស់' },
        batchPreviewInfo: { innerText: 'Ready' }
    };
    const { context, calls, toasts } = createAdminContext([
        { id: 'song-1', album: 'Worship', title: 'Jesus Is Lord' }
    ], elements);
    let uploadCount = 0;
    context.batchImagesArray = [{ name: ' jesus is lord ', file: 'image-data' }];
    context.uploadToCloudinary = async () => {
        uploadCount += 1;
        return 'https://example.test/image.jpg';
    };

    await vm.runInContext('handleBatchSaveSongs()', context);

    assert.equal(calls.some(([type]) => type === 'batch'), false);
    assert.equal(uploadCount, 0);
    assert.equal(toasts[0][1], 'warning');
    assert.equal(elements.batchSaveBtn.disabled, false);
});

test('batch import rejects filenames with no song title', async () => {
    const elements = {
        batchAlbumSelect: { value: 'Worship' },
        batchArtist: { value: '' },
        batchSaveBtn: { disabled: false, innerText: 'បញ្ចូលទាំងអស់' },
        batchPreviewInfo: { innerText: 'Ready' }
    };
    const { context, calls, toasts } = createAdminContext([], elements);
    context.batchImagesArray = [{ name: '   ', file: 'image-data' }];

    await vm.runInContext('handleBatchSaveSongs()', context);

    assert.equal(calls.length, 0);
    assert.equal(toasts[0][1], 'warning');
    assert.equal(elements.batchSaveBtn.disabled, false);
});

test('editing a duplicate song without changing its album or title remains allowed', async () => {
    const existingSongs = [
        { id: 'song-1', album: 'Worship', title: 'Jesus Is Lord' },
        { id: 'song-2', album: 'Worship', title: 'Jesus Is Lord' }
    ];
    const elements = {
        editSongId: { value: 'song-1' },
        editSongAlbumSelect: { value: 'Worship' },
        editSongTitle: { value: 'Jesus Is Lord' },
        editSongArtist: { value: '' },
        editSongKey: { value: '' },
        editSongMediaUrl: { value: '' },
        editSongImageUrlDirect: { value: '' },
        editSongLyricsInput: { value: 'updated lyrics' },
        updateBtn: { disabled: false, innerText: 'រក្សាទុក' }
    };
    const { context, calls } = createAdminContext(existingSongs, elements);

    await vm.runInContext('handleUpdateSong({ preventDefault() {} })', context);

    assert.equal(calls.some(([type]) => type === 'where'), false);
    assert.equal(calls.some(([type, id]) => type === 'update' && id === 'song-1'), true);
});

test('image compression returns a Blob using asynchronous canvas encoding', async () => {
    const compressedImage = { type: 'image/jpeg' };
    const canvas = {
        getContext: () => ({ drawImage() {} }),
        toBlob(callback, type, quality) {
            assert.equal(type, 'image/jpeg');
            assert.equal(quality, 0.85);
            callback(compressedImage);
        }
    };
    const context = vm.createContext({
        document: { createElement: () => canvas },
        Image: class {
            constructor() {
                this.width = 2400;
                this.height = 1200;
            }
            set src(value) {
                this.source = value;
                this.onload();
            }
        },
        URL: {
            createObjectURL: () => 'blob:source',
            revokeObjectURL() {}
        }
    });
    vm.runInContext(adminSource, context);

    const result = await vm.runInContext('compressImageFile({})', context);

    assert.equal(result, compressedImage);
    assert.equal(canvas.width, 1200);
    assert.equal(canvas.height, 600);
});
