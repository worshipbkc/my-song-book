function requireEditorAccess() {
    if (typeof isEditor !== 'undefined' && isEditor) return true;
    showToast('គណនីនេះមិនមានសិទ្ធិ Editor ទេ', 'error');
    return false;
}

function normalizeSongDuplicateValue(value) {
    return String(value || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

async function findDuplicateSongTitles(album, titles, excludedSongId = '') {
    const snapshot = await db.collection('songs').where('album', '==', album).get();
    const existingTitles = new Set(
        snapshot.docs
            .filter(doc => doc.id !== excludedSongId)
            .map(doc => normalizeSongDuplicateValue(doc.data().title))
            .filter(Boolean)
    );
    const seenTitles = new Set(existingTitles);

    return titles.filter(title => {
        const key = normalizeSongDuplicateValue(title);
        if (!key) return false;
        if (seenTitles.has(key)) return true;
        seenTitles.add(key);
        return false;
    });
}

function showDuplicateSongWarning(duplicateCount) {
    const message = duplicateCount === 1
        ? 'មានបទចំណងជើងដូចគ្នាក្នុង Album នេះរួចហើយ។ សូមពិនិត្យមើល។'
        : `មានចំណងជើងបទស្ទួន ${duplicateCount} ក្នុង Album នេះ។ សូមពិនិត្យមើល។`;
    showToast(message, 'warning');
}

async function addNewAlbum() {
    if (!requireEditorAccess()) return;
    const albumName = prompt("បញ្ចូលឈ្មោះ Album ថ្មី៖");
    if (!albumName || !albumName.trim()) return;
    try {
        await db.collection("albums").add({ name: albumName.trim() });
        showToast('បង្កើត Album រួចរាល់', 'success', 'create');
    } catch (error) {
        console.error('Unable to create album:', error);
        showToast(`បង្កើត Album មិនបាន៖ ${error.message}`, 'error');
    }
}

async function deleteAlbum(event, albumName) {
    event.stopPropagation();
    if (!requireEditorAccess() || !confirm(`លុប Album "${albumName}"?`)) return;
    try {
        const snapshot = await db.collection("albums").where("name", "==", albumName).get();
        await Promise.all(snapshot.docs.map((doc) => doc.ref.delete()));
        showToast('លុប Album រួចរាល់', 'success', 'delete');
    } catch (error) {
        console.error('Unable to delete album:', error);
        showToast(`លុប Album មិនបាន៖ ${error.message}`, 'error');
    }
}

async function uploadToCloudinary(imageFile) {
    const formData = new FormData();
    if (typeof Blob !== 'undefined' && imageFile instanceof Blob) formData.append('file', imageFile, 'song-cover.jpg');
    else formData.append('file', imageFile);
    formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
    formData.append('folder', 'worship_songs');
    const res = await fetch(CLOUDINARY_URL, { method: 'POST', body: formData });
    const data = await res.json();
    if (res.ok && data.secure_url) return data.secure_url;
    throw new Error(data.error ? data.error.message : 'Upload ទៅ Cloudinary មិនបានសម្រេច');
}

function compressImageFile(file) {
    return new Promise((resolve, reject) => {
        const sourceUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(sourceUrl);
            const canvas = document.createElement('canvas');
            let width = img.width;
            let height = img.height;
            const maxDim = 1200;
            if (width > maxDim || height > maxDim) {
                if (width > height) {
                    height = Math.round((height * maxDim) / width);
                    width = maxDim;
                } else {
                    width = Math.round((width * maxDim) / height);
                    height = maxDim;
                }
            }
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext('2d');
            if (!context) {
                reject(new Error('មិនអាចដំណើរការរូបភាពបានទេ'));
                return;
            }
            if (typeof canvas.toBlob !== 'function') {
                reject(new Error('កម្មវិធីរុករកមិនគាំទ្រការបង្ហាប់រូបភាពទេ'));
                return;
            }
            try {
                context.drawImage(img, 0, 0, width, height);
                canvas.toBlob(blob => {
                    if (blob) resolve(blob);
                    else reject(new Error('មិនអាចបង្ហាប់រូបភាពបានទេ'));
                }, 'image/jpeg', 0.85);
            } catch (error) {
                reject(error);
            }
        };
        img.onerror = () => {
            URL.revokeObjectURL(sourceUrl);
            reject(new Error('មិនអាចអានរូបភាពនេះបានទេ'));
        };
        img.src = sourceUrl;
    });
}

async function processAndCompressFile(file, imgElemId, containerId, callback) {
    if (!file) return;
    try {
        const compressedImage = await compressImageFile(file);
        const imageElement = document.getElementById(imgElemId);
        const container = document.getElementById(containerId);
        if (!imageElement || !container) throw new Error('មិនអាចបង្ហាញរូបភាពបានទេ');
        if (imageElement.dataset.previewObjectUrl) URL.revokeObjectURL(imageElement.dataset.previewObjectUrl);
        imageElement.dataset.previewObjectUrl = URL.createObjectURL(compressedImage);
        imageElement.src = imageElement.dataset.previewObjectUrl;
        container.style.display = 'block';
        callback(compressedImage);
    } catch (error) {
        console.error('Unable to process song image:', error);
        showToast(`មិនអាចដំណើរការរូបភាពបាន៖ ${error.message}`, 'error');
    }
}

function handleFileSelect(e) { processAndCompressFile(e.target.files[0], 'previewImg', 'previewContainer', imageFile => selectedImageFile = imageFile); }
function removeSelectedImage(e) {
    if (e) e.stopPropagation();
    selectedImageFile = '';
    const image = document.getElementById('previewImg');
    if (image && image.dataset.previewObjectUrl) URL.revokeObjectURL(image.dataset.previewObjectUrl);
    document.getElementById('songImageFile').value = '';
    document.getElementById('previewContainer').style.display = 'none';
}
function handleEditFileSelect(e) { processAndCompressFile(e.target.files[0], 'editPreviewImg', 'editPreviewContainer', imageFile => selectedEditImageFile = imageFile); }
function removeSelectedEditImage(e) {
    if (e) e.stopPropagation();
    selectedEditImageFile = '';
    const image = document.getElementById('editPreviewImg');
    if (image && image.dataset.previewObjectUrl) URL.revokeObjectURL(image.dataset.previewObjectUrl);
    document.getElementById('editSongImageFile').value = '';
    document.getElementById('editPreviewContainer').style.display = 'none';
}

async function handleBatchFilesSelect(e) {
    const files = Array.from(e.target.files); batchImagesArray = []; const previewInfo = document.getElementById('batchPreviewInfo'); const saveBtn = document.getElementById('batchSaveBtn');
    if (files.length === 0) { previewInfo.innerText = ''; saveBtn.disabled = true; return; }
    previewInfo.innerText = `ជ្រើសរើសបាន ${files.length} រូបភាព...`;
    saveBtn.disabled = true;
    try {
        for (const file of files) {
            batchImagesArray.push({
                name: file.name.replace(/\.[^/.]+$/, ""),
                file: await compressImageFile(file)
            });
        }
        previewInfo.innerText = `រួចរាល់ ${files.length} រូបភាព! ចុច "បញ្ចូលទាំងអស់"`;
        saveBtn.disabled = false;
    } catch (error) {
        batchImagesArray = [];
        previewInfo.innerText = 'មិនអាចដំណើរការរូបភាពបានទេ។';
        console.error('Unable to process batch song images:', error);
        showToast(`មិនអាចដំណើរការរូបភាពបាន៖ ${error.message}`, 'error');
    }
}

async function handleBatchSaveSongs() {
    if (!requireEditorAccess()) return;
    const album = document.getElementById('batchAlbumSelect').value; const artist = document.getElementById('batchArtist').value.trim(); const saveBtn = document.getElementById('batchSaveBtn'); const previewInfo = document.getElementById('batchPreviewInfo');
    if (batchImagesArray.length === 0) return; saveBtn.disabled = true;
    try {
        const titles = batchImagesArray.map(item => item.name);
        if (titles.some(title => !normalizeSongDuplicateValue(title))) {
            showToast('មានឈ្មោះឯកសារទទេ។ សូមប្តូរឈ្មោះរូបភាពមុនបញ្ចូល។', 'warning');
            return;
        }
        const duplicates = await findDuplicateSongTitles(album, titles);
        if (duplicates.length > 0) {
            showDuplicateSongWarning(duplicates.length);
            return;
        }

        let count = 0; const batch = db.batch();
        for (const item of batchImagesArray) {
            count++; previewInfo.innerText = `Upload (${count}/${batchImagesArray.length})...`;
            const cloudUrl = await uploadToCloudinary(item.file);
            batch.set(db.collection("songs").doc(), { album: album, title: item.name, artist: artist, songKey: "", mediaUrl: "", imageUrl: cloudUrl, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
        }
        previewInfo.innerText = 'កំពុងរក្សាទុក...'; await batch.commit();
        document.getElementById('batchImageFiles').value = ''; document.getElementById('batchPreviewInfo').innerText = ''; batchImagesArray = []; closeModal('batchAddModal'); showToast('បញ្ចូលជោគជ័យទាំងអស់', 'success', 'create');
    } catch (err) { showToast('បរាជ័យ៖ ' + err.message, 'error'); } 
    finally { saveBtn.disabled = false; saveBtn.innerText = 'បញ្ចូលទាំងអស់'; }
}

function switchInputType(modalType, inputType) {
    if (modalType === 'add') {
        document.getElementById('tabAddImg').classList.toggle('active', inputType === 'image');
        document.getElementById('tabAddText').classList.toggle('active', inputType === 'text');
        document.getElementById('addSectionImage').style.display = inputType === 'image' ? 'block' : 'none';
        document.getElementById('addSectionText').style.display = inputType === 'text' ? 'block' : 'none';
    } else if (modalType === 'edit') {
        document.getElementById('tabEditImg').classList.toggle('active', inputType === 'image');
        document.getElementById('tabEditText').classList.toggle('active', inputType === 'text');
        document.getElementById('editSectionImage').style.display = inputType === 'image' ? 'block' : 'none';
        document.getElementById('editSectionText').style.display = inputType === 'text' ? 'block' : 'none';
    }
}
async function handleAddSong(e) {
    e.preventDefault();
    if (!requireEditorAccess()) return;
    const album = document.getElementById('songAlbumSelect').value; 
    const title = document.getElementById('songTitle').value.trim(); 
    const artist = document.getElementById('songArtist').value.trim(); 
    const songKey = document.getElementById('songKey').value.trim(); 
    const mediaUrl = document.getElementById('songMediaUrl').value.trim(); 
    const directUrl = document.getElementById('songImageUrlDirect').value.trim();
    const lyrics = document.getElementById('songLyricsInput').value; 
    
    if (!album || !title) {
        showToast('សូមបញ្ចូលចំណងជើងបទ និងជ្រើសរើស Album។', 'warning');
        return;
    }

    if (!selectedImageFile && !directUrl && !lyrics.trim()) { 
        showToast('សូមជ្រើសរើសរូបភាព ឬវាយអត្ថបទបញ្ជូល', 'warning'); return; 
    }
    
    const saveBtn = document.getElementById('saveBtn'); saveBtn.disabled = true; saveBtn.innerText = 'កំពុងរក្សាទុក...';
    try {
        const duplicates = await findDuplicateSongTitles(album, [title]);
        if (duplicates.length > 0) {
            showDuplicateSongWarning(duplicates.length);
            return;
        }

        let finalImageUrl = directUrl; 
        if (selectedImageFile) finalImageUrl = await uploadToCloudinary(selectedImageFile);
        
        await db.collection("songs").add({ 
            album, title, artist, songKey, mediaUrl, 
            imageUrl: finalImageUrl, 
            lyrics: lyrics, 
            createdAt: firebase.firestore.FieldValue.serverTimestamp() 
        });
        
        document.getElementById('addSongForm').reset(); 
        document.getElementById('songLyricsInput').value = '';
        removeSelectedImage(null); 
        closeModal('addSongModal'); 
        showToast('បញ្ចូលបទចម្រៀងរួចរាល់', 'success', 'create');
    } catch (err) { showToast('មានបញ្ហា៖ ' + err.message, 'error'); } 
    finally { saveBtn.disabled = false; saveBtn.innerText = 'រក្សាទុក'; }
}
function openEditSongModal(songId) {
    if (!requireEditorAccess()) return;
    const song = songsList.find(s => s.id === songId); if (!song) return;
    document.getElementById('editSongId').value = song.id; 
    document.getElementById('editSongAlbumSelect').value = song.album || customAlbums[0]; 
    document.getElementById('editSongTitle').value = song.title || ''; 
    document.getElementById('editSongArtist').value = song.artist || ''; 
    document.getElementById('editSongKey').value = song.songKey || ''; 
    document.getElementById('editSongMediaUrl').value = song.mediaUrl || ''; 
    document.getElementById('editSongImageUrlDirect').value = song.imageUrl && !song.imageUrl.startsWith('data:') ? song.imageUrl : '';
    document.getElementById('editSongLyricsInput').value = song.lyrics || ''; 
    
    if (song.imageUrl && song.imageUrl.startsWith('data:')) { 
        selectedEditImageFile = song.imageUrl; 
        document.getElementById('editPreviewImg').src = song.imageUrl; 
        document.getElementById('editPreviewContainer').style.display = 'block'; 
    } else removeSelectedEditImage(null);

    if (song.lyrics && song.lyrics.trim().length > 0) {
        switchInputType('edit', 'text');
    } else {
        switchInputType('edit', 'image');
    }
    openModal('editSongModal');
}
async function handleUpdateSong(e) {
    e.preventDefault();
    if (!requireEditorAccess()) return;
    const id = document.getElementById('editSongId').value; 
    const album = document.getElementById('editSongAlbumSelect').value; 
    const title = document.getElementById('editSongTitle').value.trim(); 
    const artist = document.getElementById('editSongArtist').value.trim(); 
    const songKey = document.getElementById('editSongKey').value.trim(); 
    const mediaUrl = document.getElementById('editSongMediaUrl').value.trim(); 
    const directUrl = document.getElementById('editSongImageUrlDirect').value.trim();
    const lyrics = document.getElementById('editSongLyricsInput').value; 
    
    const updateBtn = document.getElementById('updateBtn'); updateBtn.disabled = true; updateBtn.innerText = 'កំពុងរក្សាទុក...';
    try {
        const originalSong = songsList.find(song => song.id === id);
        const titleUnchanged = originalSong &&
            normalizeSongDuplicateValue(originalSong.title) === normalizeSongDuplicateValue(title) &&
            normalizeSongDuplicateValue(originalSong.album) === normalizeSongDuplicateValue(album);
        if (!titleUnchanged) {
            const duplicates = await findDuplicateSongTitles(album, [title], id);
            if (duplicates.length > 0) {
                showDuplicateSongWarning(duplicates.length);
                return;
            }
        }

        const updateData = { album, title, artist, songKey, mediaUrl, lyrics, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
        if (selectedEditImageFile) { 
            updateBtn.innerText = 'Upload រូបភាពថ្មី...'; 
            updateData.imageUrl = await uploadToCloudinary(selectedEditImageFile); 
        } else if (directUrl) {
            updateData.imageUrl = directUrl;
        }
        await db.collection("songs").doc(id).update(updateData); 
        closeModal('editSongModal'); 
        showToast('កែប្រែបានជោគជ័យ', 'success');
    } catch (err) { showToast('កែប្រែមិនបានសម្រេច៖ ' + err.message, 'error'); } 
    finally { updateBtn.disabled = false; updateBtn.innerText = 'រក្សាទុក'; }
}
async function deleteSong(songId) {
    if (!requireEditorAccess() || !confirm('តើអ្នកពិតជាចង់លុបបទចម្រៀងនេះមែនទេ?')) return;
    try {
        await db.collection("songs").doc(songId).delete();
        showToast('លុបបទចម្រៀងរួចរាល់', 'success', 'delete');
    } catch (error) {
        console.error('Unable to delete song:', error);
        showToast(`លុបបទចម្រៀងមិនបាន៖ ${error.message}`, 'error');
    }
}