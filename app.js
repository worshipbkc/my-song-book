const firebaseConfig = {
    apiKey: "AIzaSyA1sUfsUCsfqFYBAG7xEVhwP0Y64d5TA_8",
    authDomain: "worship-bkc.firebaseapp.com",
    projectId: "worship-bkc",
    storageBucket: "worship-bkc.firebasestorage.app",
    messagingSenderId: "585802631589",
    appId: "1:585802631589:web:ebeaa5f89cac319309404c",
    measurementId: "G-NRX7KRF6TY"
};
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
firebase.firestore().enablePersistence({ synchronizeTabs: true }).catch((err) => {
    console.warn('Firestore offline persistence is unavailable:', err);
});

const db = firebase.firestore();
const auth = firebase.auth();
const CLOUDINARY_URL = "https://api.cloudinary.com/v1_1/jgc1rmgz/image/upload";
const CLOUDINARY_UPLOAD_PRESET = "my_song_unsigned";
const ADMIN_EMAILS = new Set(["phallakhum6@gmail.com"]);
const EDITOR_EMAILS = new Set([
    "khumphalla5@gmail.com",
    "ahbig272371@gmail.com",
    "phallaking3@gmail.com"
]);

auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch((error) => {
    console.warn('Firebase Auth persistence is unavailable:', error);
});

let currentUser = null;
let isEditor = false;
let isAdmin = false;
let firestoreReachable = null;
let songsList = [];          
let customAlbums = ['ទំនុកដំកើង', 'ទំនុកខ្មែរបរិសុទ្ធ'];
let playlists = readStoredJson('user_playlists', {}, isStoredPlaylistMap);
let playlistDataReady = false;
let playlistDataLoadFailed = false;
let playlistCreationPromptPending = false;
let hasAutoPromptedPlaylistCreation = false;
let pendingPlaylistSongId = null;
let globalSetlists = {};
let hasCheckedMonthlySetlists = false;

function listenToGlobalSetlists() {
    db.collection("public_settings").doc("setlists").onSnapshot((doc) => {
        if (doc.exists) {
            globalSetlists = doc.data();
        } else {
            globalSetlists = {};
        }
        
        if (isEditor && !hasCheckedMonthlySetlists) {
            hasCheckedMonthlySetlists = true;
            checkAndResetMonthlySetlists();
        }
        
        const viewHome = document.getElementById('viewHome');
        if (viewHome && viewHome.classList.contains('active')) {
            renderHomeView();
        }
        
        if (currentFilterType === 'SETLIST') {
            renderSongs();
        }
    }, (error) => {
        console.error("Firebase Setlist Error:", error);
        if(isEditor) showToast("បញ្ហា Firebase Rules: " + error.message, "error");
    });
}
// មុខងារ Debounce ពន្យារពេល Search
function debounce(func, delay) {
    let timeoutId;
    return function (...args) {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => { func.apply(this, args); }, delay);
    };
}
const debouncedSearchInput = debounce(handleSearchInput, 300);
const debouncedHomeSearch = debounce(handleHomeSearch, 300);


let currentFilterType = 'ALL';      
let currentFilterValue = 'ALL';     
let songsReturnTab = null;
let homeSearchScope = 'all';

let selectedImageFile = '';
let selectedEditImageFile = '';
let batchImagesArray = [];
let currentFilteredSongs = [];
let currentFullscreenIndex = 0;

let displayedItemCount = 20;
const CHUNK_SIZE = 20;
let isLoadingMore = false;
let isDataLoaded = false;
let songsLoadError = false;
let deferredPrompt = null;
let songsListenerUnsubscribe = null;
let scrollObserver = null;

let dragSrcId = null;
let wakeLock = null;

let isAutoScrolling = false;
let autoScrollSpeed = 0.5;
let autoScrollFrameReq = null;

let currentTransposeStep = 0;
let baseSongKey = "C";
const keysSharp = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const keysFlat  = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

async function syncPlaylistsToCloud() {
    if (currentUser) {
        try {
            await db.collection("users").doc(currentUser.uid).set(
                { playlists: playlists },
                { mergeFields: ['playlists'] }
            );
            return true;
        } catch (err) {
            console.error("Cloud Sync Error", err);
            return false;
        }
    }
    return true;
}

async function requestWakeLock() {
    try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } 
    catch (err) { console.log('Wake Lock Error:', err); }
}

function releaseWakeLock() {
    if (wakeLock !== null) { wakeLock.release(); wakeLock = null; }
}

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(error => {
            console.warn('Service worker registration failed:', error);
        });
    });
}

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const installBtn = document.getElementById('installPwaBtn');
    if (installBtn) installBtn.style.display = 'flex';
});

function installPwaApp() {
    if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(() => {
            deferredPrompt = null;
            document.getElementById('installPwaBtn').style.display = 'none';
        });
    }
}

function checkAndShowIosInstallGuide() {
    const isIos = /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase());
    const isStandalone = ('standalone' in window.navigator) && (window.navigator.standalone);
    if (isIos && !isStandalone) {
        const installBtn = document.getElementById('installPwaBtn');
        installBtn.style.display = 'flex';
        installBtn.onclick = function() {
            alert("នៅលើ iPhone៖ សូមចុចប៊ូតុង Share នៅផ្នែកខាងក្រោម រួចរំកិលចុះក្រោម រួចជ្រើសរើស 'Add to Home Screen' ដើម្បីដំឡើង App នេះ។");
        };
    }
}

function vibratePhone(pattern = 50) {
    if (localStorage.getItem('ui_vibration_enabled') === 'false') return;
    if (navigator.vibrate) navigator.vibrate(pattern);
}

function vibrateUiFeedback(type) {
    const patterns = {
        light: {
            create: [15],
            delete: [15, 25, 15],
            success: [20],
            error: [45, 25, 45]
        },
        standard: {
            create: [25],
            delete: [20, 35, 20],
            success: [35],
            error: [80, 35, 80]
        }
    };
    const pattern = patterns[getUiVibrationStyle()][type];
    if (pattern) vibratePhone(pattern);
}

function getUiVibrationStyle() {
    const style = localStorage.getItem('ui_vibration_style');
    return ['light', 'standard'].includes(style) ? style : 'light';
}

let uiSoundAudioContext = null;

function getUiSoundVolume() {
    const savedVolume = localStorage.getItem('ui_sounds_volume');
    if (savedVolume === null) return 60;
    const parsedVolume = Number(savedVolume);
    return Number.isFinite(parsedVolume)
        ? Math.round(Math.max(0, Math.min(100, parsedVolume)))
        : 60;
}

function getUiSoundStyle() {
    const style = localStorage.getItem('ui_sounds_style');
    return ['standard', 'soft', 'bright'].includes(style) ? style : 'standard';
}

function getUiSoundAudioContext() {
    if (localStorage.getItem('ui_sounds_enabled') === 'false') return null;

    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;

    try {
        if (!uiSoundAudioContext) uiSoundAudioContext = new AudioContext();
        if (uiSoundAudioContext.state === 'suspended') {
            uiSoundAudioContext.resume().catch(error => {
                console.warn('Unable to resume UI sound audio:', error);
            });
        }
        return uiSoundAudioContext;
    } catch (error) {
        console.warn('Unable to initialize UI sound audio:', error);
        return null;
    }
}

function playUiSound(type) {
    const cues = {
        create: [{ frequency: 880, delay: 0, duration: 0.11 }],
        delete: [
            { frequency: 523, delay: 0, duration: 0.1 },
            { frequency: 349, delay: 0.1, duration: 0.12 }
        ],
        success: [
            { frequency: 587, delay: 0, duration: 0.11 },
            { frequency: 784, delay: 0.1, duration: 0.16 }
        ],
        error: [
            { frequency: 247, delay: 0, duration: 0.11 },
            { frequency: 196, delay: 0.1, duration: 0.13 }
        ]
    };
    const cue = cues[type];
    if (!cue) return;

    const profiles = {
        standard: { waveform: 'sine', frequencyScale: 1, durationScale: 1, gain: 0.2 },
        soft: { waveform: 'sine', frequencyScale: 0.82, durationScale: 1.25, gain: 0.14 },
        bright: { waveform: 'triangle', frequencyScale: 1.12, durationScale: 0.82, gain: 0.17 }
    };
    const profile = profiles[getUiSoundStyle()];
    const volume = getUiSoundVolume();
    if (volume === 0) return;

    const audioContext = getUiSoundAudioContext();
    if (!audioContext) return;

    try {
        cue.forEach(({ frequency, delay, duration }) => {
            const startTime = audioContext.currentTime + delay;
            const oscillator = audioContext.createOscillator();
            const gain = audioContext.createGain();
            const noteDuration = duration * profile.durationScale;
            oscillator.type = profile.waveform;
            oscillator.frequency.setValueAtTime(frequency * profile.frequencyScale, startTime);
            gain.gain.setValueAtTime(0.0001, startTime);
            gain.gain.exponentialRampToValueAtTime(profile.gain * volume / 100, startTime + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, startTime + noteDuration);
            oscillator.connect(gain);
            gain.connect(audioContext.destination);
            oscillator.start(startTime);
            oscillator.stop(startTime + noteDuration + 0.01);
        });
    } catch (error) {
        console.warn('Unable to play UI sound:', error);
    }
}

document.addEventListener('pointerdown', getUiSoundAudioContext, { once: true, passive: true });
document.addEventListener('keydown', getUiSoundAudioContext, { once: true });

function showToast(message, type = 'info', soundType = null) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let icon = 'fa-circle-info';
    if (type === 'success') icon = 'fa-circle-check';
    if (type === 'error') icon = 'fa-circle-xmark';
    if (type === 'warning') icon = 'fa-triangle-exclamation';
    
    toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span></span>`;
    toast.querySelector('span').textContent = String(message);
    container.appendChild(toast);
    
    setTimeout(() => toast.classList.add('show'), 10);
    const feedbackSound = soundType || (type === 'success' || type === 'error' ? type : null);
    if (feedbackSound) playUiSound(feedbackSound);
    if (feedbackSound) vibrateUiFeedback(feedbackSound);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function startVoiceSearch() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { 
        showToast('Browser របស់អ្នកមិនគាំទ្រមុខងារស្វែងរកដោយសំឡេងទេ', 'warning'); 
        return; 
    }
    
    const recognition = new SpeechRecognition();
    recognition.lang = 'km-KH'; 
    recognition.interimResults = false;
    
    recognition.onstart = function() { 
        document.getElementById('voiceSearchBtn').style.color = 'var(--danger)'; 
        showToast('កំពុងស្តាប់...', 'info'); 
    };
    
    recognition.onresult = function(event) {
        const transcript = event.results[0][0].transcript;
        document.getElementById('searchInput').value = transcript;
        handleSearchInput();
    };
    
    recognition.onend = function() { 
        document.getElementById('voiceSearchBtn').style.color = 'var(--primary)'; 
    };
    
    recognition.onerror = function(event) {
        let errorMsg = 'មិនអាចស្តាប់បានច្បាស់ សូមព្យាយាមម្តងទៀត';
        if (event.error === 'not-allowed') { errorMsg = 'សូមបើកសិទ្ធិ (Allow) ឲ្យកម្មវិធីប្រើប្រាស់ Microphone សិន'; } 
        else if (event.error === 'network') { errorMsg = 'សូមភ្ជាប់អ៊ីនធឺណិតដើម្បីប្រើប្រាស់មុខងារសំឡេង'; } 
        else if (event.error === 'no-speech') { errorMsg = 'មិនមានសំឡេងចូលទេ'; }
        showToast(errorMsg, 'warning');
        document.getElementById('voiceSearchBtn').style.color = 'var(--primary)';
    }
    recognition.start();
}

let dbIndexed = null;
function initIndexedDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('SongAppOfflineDB', 1);
        request.onerror = (e) => reject(e);
        request.onsuccess = (e) => { dbIndexed = e.target.result; resolve(dbIndexed); };
        request.onupgradeneeded = (e) => {
            const database = e.target.result;
            if (!database.objectStoreNames.contains('offlineSongs')) database.createObjectStore('offlineSongs', { keyPath: 'id' });
        };
    });
}

function toggleFilterUI(isFiltered) {
    const filterChips = document.querySelector('.filter-chips');
    const backBtn = document.getElementById('backButton');
    const iconCircle = document.querySelector('.section-title .icon-circle');

    if (isFiltered) {
        if (filterChips) filterChips.style.display = 'none';
        if (iconCircle) iconCircle.style.display = 'none';
        if (backBtn) backBtn.style.display = 'block';
    } else {
        if (filterChips) filterChips.style.display = 'flex';
        if (iconCircle) iconCircle.style.display = 'flex';
        if (backBtn) backBtn.style.display = 'none';
    }
}

function goBackToMain() {
    const prevFilterType = currentFilterType;
    const prevFilterValue = currentFilterValue; 

    let returnTab = songsReturnTab;
    if (!returnTab) {
        if (prevFilterType === 'ALBUM') returnTab = 'albums';
        else if (prevFilterType === 'PLAYLIST') returnTab = prevFilterValue === 'Favorite' ? 'home' : 'playlists';
        else if (['SETLIST', 'RECENT', 'HISTORY'].includes(prevFilterType)) returnTab = 'home';
        else returnTab = 'songs';
    }
    songsReturnTab = null;
    resetFilters(false);
    switchTab(returnTab);
}

function hideSplashScreen() {
    const splash = document.getElementById('splashScreen');
    if (splash) splash.classList.add('hide');

    const greeting = document.getElementById('newYearGreeting');
    if (greeting && !greeting.dataset.scheduled && shouldShowNewYearGreeting()) {
        greeting.dataset.scheduled = 'true';
        setTimeout(() => {
            const image = greeting.querySelector('img');
            if (image) image.src = image.src;
            greeting.classList.add('is-visible');
            setTimeout(() => greeting.classList.remove('is-visible'), 5600);
        }, 400);
    }
}

function shouldShowNewYearGreeting(now = new Date()) {
    return now.getTime() < new Date(2027, 0, 3).getTime();
}

function scheduleSplashHide() {
    setTimeout(hideSplashScreen, 1200);
    setTimeout(hideSplashScreen, 3000);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scheduleSplashHide, { once: true });
} else {
    scheduleSplashHide();
}

window.onload = async function() {

    window.oncontextmenu = function(event) {
        if (event.target.tagName !== 'INPUT' && event.target.tagName !== 'TEXTAREA') {
            event.preventDefault(); 
            event.stopPropagation();
            return false;
        }
    };

    applyStoredTheme();
    applyBackgroundPreference();
    applyBannerPreference();
    applyChristmasSeasonalTheme();
    scheduleNextSeasonalThemeChange();
    localStorage.removeItem('app_view_mode');
    applySettingsToggles(); 
    listenToAuth();
    listenToAlbums();
    listenToGlobalSetlists();
    renderSongsListOnly();
    checkAndShowIosInstallGuide();
    updateOnlineStatus();
    checkNewSongsNotification();

    try {
        await initIndexedDB();
        updateOfflineStorageSummary();
        const offlineSongs = await loadSongsFromIndexedDB();
        if (offlineSongs && offlineSongs.length > 0) {
            songsList = offlineSongs;
            isDataLoaded = true;
            renderSongs();
            renderHomeView();
            updateTotalSongCount();
            markFetchCompleted();
            checkNewSongsNotification();
        } else {
            fetchAllSongsSilently();
        }
    } catch (e) {
        console.warn('Offline song storage is unavailable:', e);
        fetchAllSongsSilently();
    }

    listenToSongsChanges();
    initPinchToZoom();
    setupIntersectionObserver();
    setupDropZoneHandlers();

    document.addEventListener('click', function(e) {
        const searchBox = document.querySelector('.search-box');
        if (searchBox && !searchBox.contains(e.target)) hideSearchDropdown();

        if (!e.target.closest('.card-dropdown') && !e.target.closest('.btn-more-options')) {
            document.querySelectorAll('.card-dropdown').forEach(el => el.classList.remove('show'));
        }
        
        const profilePopup = document.getElementById('profilePopup');
        const profileBtn = document.getElementById('homeProfileBtn');
        if (profilePopup && profileBtn && !profilePopup.contains(e.target) && !profileBtn.contains(e.target)) {
            profilePopup.classList.remove('show');
            profileBtn.classList.remove('active');
        }
    });
    
    document.querySelectorAll('.modal').forEach(modal => {
        modal.addEventListener('click', (e) => {
            if(e.target === modal) closeModal(modal.id);
        });
    });
};

function setupDropZoneHandlers() {
    setupSingleDropZone('dropZone', 'previewImg', 'previewContainer', imageFile => selectedImageFile = imageFile);
    setupSingleDropZone('editDropZone', 'editPreviewImg', 'editPreviewContainer', imageFile => selectedEditImageFile = imageFile);
}

function setupSingleDropZone(zoneId, imgElemId, containerId, callback) {
    const zone = document.getElementById(zoneId);
    if (!zone) return;

    zone.addEventListener('paste', (e) => {
        e.stopPropagation();
        const items = (e.clipboardData || e.originalEvent.clipboardData).items;
        for (let item of items) {
            if (item.type.indexOf('image') !== -1) {
                const file = item.getAsFile();
                processAndCompressFile(file, imgElemId, containerId, callback);
                break;
            }
        }
    });

    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
        zone.addEventListener(eventName, (e) => { e.preventDefault(); e.stopPropagation(); }, false);
    });

    ['dragenter', 'dragover'].forEach(eventName => zone.addEventListener(eventName, () => zone.classList.add('dragover'), false));
    ['dragleave', 'drop'].forEach(eventName => zone.addEventListener(eventName, () => zone.classList.remove('dragover'), false));

    zone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files && files.length > 0 && files[0].type.startsWith('image/')) processAndCompressFile(files[0], imgElemId, containerId, callback);
    });
}

function updateTotalSongCount() {
    const countEl = document.getElementById('totalSongCountBadge');
    if (countEl && songsList) {
        const count = currentFilterType === 'CHRISTMAS' ? currentFilteredSongs.length : songsList.length;
        countEl.innerText = `${count} បទ`;
    }
    updateDesktopSidebarCounts();
}

function updateDesktopSidebarCounts() {
    const allCount = document.getElementById('desktopCountAll');
    const recentCount = document.getElementById('desktopCountRecent');
    const favoriteCount = document.getElementById('desktopCountFavorite');
    const albumsCount = document.getElementById('desktopCountAlbums');
    if (allCount) allCount.textContent = String(songsList.length);

    if (recentCount) {
        const oneWeekAgo = Date.now() - (7 * 24 * 60 * 60 * 1000);
        const recentSongs = songsList.filter(song => {
            const createdAt = song.createdAt && song.createdAt.seconds ? song.createdAt.seconds * 1000 : 0;
            return createdAt >= oneWeekAgo;
        });
        recentCount.textContent = String(recentSongs.length);
    }

    if (favoriteCount) {
        const favorites = playlists['Favorite'] || [];
        favoriteCount.textContent = String(favorites.length);
    }

    if (albumsCount) albumsCount.textContent = String((customAlbums || []).length);
}

function normalizeFirestoreTimestamp(timestamp) {
    if (!timestamp) return null;
    if (Number.isFinite(timestamp.seconds)) {
        return {
            seconds: timestamp.seconds,
            nanoseconds: Number.isFinite(timestamp.nanoseconds) ? timestamp.nanoseconds : 0
        };
    }

    const milliseconds = timestamp instanceof Date
        ? timestamp.getTime()
        : typeof timestamp.toDate === 'function'
            ? timestamp.toDate().getTime()
            : typeof timestamp === 'string'
                ? Date.parse(timestamp)
                : Number.isFinite(timestamp)
                    ? (Math.abs(timestamp) < 100000000000 ? timestamp * 1000 : timestamp)
                    : NaN;
    if (!Number.isFinite(milliseconds)) return null;

    const seconds = Math.floor(milliseconds / 1000);
    return { seconds, nanoseconds: (milliseconds - seconds * 1000) * 1000000 };
}

function compareSongsByCreatedAtDescending(a, b) {
    const timestampA = a.createdAt || {};
    const timestampB = b.createdAt || {};
    const secondsA = Number.isFinite(timestampA.seconds) ? timestampA.seconds : 0;
    const secondsB = Number.isFinite(timestampB.seconds) ? timestampB.seconds : 0;
    if (secondsA !== secondsB) return secondsB - secondsA;

    const nanosecondsA = Number.isFinite(timestampA.nanoseconds) ? timestampA.nanoseconds : 0;
    const nanosecondsB = Number.isFinite(timestampB.nanoseconds) ? timestampB.nanoseconds : 0;
    return nanosecondsB - nanosecondsA;
}

function setQuickFilter(type, btnElement) {
    document.querySelectorAll('.chip-btn').forEach(btn => btn.classList.remove('active'));
    if (btnElement) btnElement.classList.add('active');

    if (type === 'ALL') resetFilters();
    else if (type === 'RECENT') {
        document.getElementById('searchInput').value = '';
        document.getElementById('clearSearchBtn').style.display = 'none';
        hideSearchDropdown();
        document.getElementById('sectionTitleText').innerText = "បទថ្មីៗ";
        document.getElementById('currentAlbumSubtitle').innerHTML = `Khmer Christian Worship Songs`;
        currentFilterType = 'RECENT'; currentFilterValue = 'RECENT';
        toggleFilterUI(true);
        renderSongs();
    } else if (type === 'FAV') {
        filterByPlaylist('Favorite');
    } else if (type === 'HISTORY') { 
        document.getElementById('searchInput').value = '';
        document.getElementById('clearSearchBtn').style.display = 'none';
        hideSearchDropdown();
        document.getElementById('sectionTitleText').innerText = "ប្រវត្តិស្តាប់ថ្មីៗ";
        document.getElementById('currentAlbumSubtitle').innerHTML = `Khmer Christian Worship Songs`;
        currentFilterType = 'HISTORY'; currentFilterValue = 'HISTORY';
        toggleFilterUI(true);
        renderSongs();
    } 
}

function listenToSongsChanges() {
    if (songsListenerUnsubscribe) songsListenerUnsubscribe();

    songsListenerUnsubscribe = db.collection("songs").onSnapshot({ includeMetadataChanges: true }, (snapshot) => {
        if (!snapshot.metadata.fromCache) {
            firestoreReachable = true;
            localStorage.setItem('songs_last_synced_at', String(Date.now()));
            updateOnlineStatus();
        }
        songsLoadError = false;
        let hasNewChanges = false;
        let hasSongCountChange = false;
        const indexedDBChanges = [];
        const changedSongIds = new Set();
        const changedImageSongIds = new Set();
        snapshot.docChanges().forEach((change) => {
            const doc = change.doc;
            const data = doc.data();
            const songItem = {
                id: doc.id,
                ...data,
                createdAt: normalizeFirestoreTimestamp(data.createdAt),
                updatedAt: normalizeFirestoreTimestamp(data.updatedAt)
            };

            if (change.type === "added") {
                const idx = songsList.findIndex(s => s.id === doc.id);
                if (idx === -1) {
                    songsList.unshift(songItem);
                    indexedDBChanges.push({ type: 'put', song: songItem });
                    changedSongIds.add(doc.id);
                    hasSongCountChange = true;
                    hasNewChanges = true;
                } else if (compareSongsByCreatedAtDescending(songsList[idx], songItem) !== 0) {
                    songsList[idx] = songItem;
                    indexedDBChanges.push({ type: 'put', song: songItem });
                    hasNewChanges = true;
                }
            }
            else if (change.type === "modified") {
                const idx = songsList.findIndex(s => s.id === doc.id);
                if (idx !== -1) {
                    const previousSong = songsList[idx];
                    if (previousSong.imageUrl !== songItem.imageUrl) changedImageSongIds.add(doc.id);
                    if (['title', 'artist', 'songKey', 'lyrics'].some(key => previousSong[key] !== songItem[key])) {
                        changedSongIds.add(doc.id);
                    }
                    songsList[idx] = songItem;
                    indexedDBChanges.push({ type: 'put', song: songItem });
                    hasNewChanges = true;
                }
            }
            else if (change.type === "removed") {
                const idx = songsList.findIndex(s => s.id === doc.id);
                if (idx !== -1) {
                    songsList.splice(idx, 1);
                    indexedDBChanges.push({ type: 'delete', id: doc.id });
                    changedSongIds.add(doc.id);
                    hasSongCountChange = true;
                    hasNewChanges = true;
                }
            }
        });

        if (hasNewChanges) {
            songsList.sort(compareSongsByCreatedAtDescending);
            isDataLoaded = true;
            const songsView = document.getElementById('viewSongs');
            if (songsView && songsView.classList.contains('active')) renderSongs();
            updateTotalSongCount();
            applySongChangesToIndexedDB(indexedDBChanges, hasSongCountChange);
            if (hasSongCountChange) checkNewSongsNotification();
            if (typeof refreshLivePlaylistSourceData === 'function') {
                refreshLivePlaylistSourceData(Array.from(changedSongIds), Array.from(changedImageSongIds));
            }
        }
        const homeView = document.getElementById('viewHome');
        if (homeView && homeView.classList.contains('active')) renderHomeView();
        updateDesktopSidebarCounts();
    }, (error) => {
        console.error("Firebase Songs Error:", error);
        firestoreReachable = false;
        updateOnlineStatus();
        if (songsList.length === 0) {
            songsLoadError = true;
            const homeView = document.getElementById('viewHome');
            const songsView = document.getElementById('viewSongs');
            if (homeView && homeView.classList.contains('active')) {
                renderHomeView();
            } else if (songsView && songsView.classList.contains('active')) {
                renderSongsLoadError(document.getElementById('songGrid'));
            }
        }
        showToast('មិនអាចទាញយកទិន្នន័យបទចម្រៀងបានទេ', 'error');
    });
}

function switchTab(tabName, returnTab = tabName) {
    if (tabName !== 'livePlaylists' && typeof closeLivePlaylistsView === 'function') {
        closeLivePlaylistsView();
    }
    if (tabName !== 'playlists') pendingPlaylistSongId = null;

    if (tabName === 'songs') {
        if (returnTab === 'songs') {
            songsReturnTab = null;
            if (currentFilterType !== 'ALL') resetFilters(false);
        } else {
            songsReturnTab = returnTab;
        }
    } else {
        songsReturnTab = null;
    }

    if (typeof window.cancelPullToRefresh === 'function') {
        window.cancelPullToRefresh();
    }

    document.querySelectorAll('.app-view').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.bottom-nav-item').forEach(el => el.classList.remove('active'));

    const mainHeader = document.getElementById('mainAppHeader');
    const isFiltered = (currentFilterType === 'ALBUM' || currentFilterType === 'PLAYLIST' || currentFilterType === 'SETLIST' || currentFilterType === 'CHRISTMAS');

    if (tabName !== 'tuner' && typeof isTunerActive !== 'undefined' && isTunerActive) {
        toggleTunerAction(); 
    }

    if (tabName === 'home') {
        if (mainHeader) mainHeader.style.display = 'none';
        document.getElementById('viewHome').classList.add('active');
        const navBtn = document.getElementById('navHomeBtn');
        if (navBtn) navBtn.classList.add('active');
        renderHomeView();
    } else if (tabName === 'songs') {
        if (mainHeader) mainHeader.style.display = 'none';
        document.getElementById('viewSongs').classList.add('active');
        const navButtonIds = {
            home: 'navHomeBtn',
            songs: 'navSongsBtn',
            albums: 'navAlbumsBtn',
            settings: 'navProfileBtn'
        };
        const navButtonId = navButtonIds[returnTab];
        const navBtn = navButtonId ? document.getElementById(navButtonId) : null;
        if (navBtn) navBtn.classList.add('active');
        renderSongs();
    } else if (tabName === 'albums') {
        if (mainHeader) mainHeader.style.display = 'none';
        document.getElementById('viewAlbums').classList.add('active');
        const navBtn = document.getElementById('navAlbumsBtn');
        if (navBtn) navBtn.classList.add('active');
        renderAlbumsView();
    } else if (tabName === 'playlists') {
        if (mainHeader) mainHeader.style.display = 'none';
        document.getElementById('viewPlaylists').classList.add('active');
        playlistCreationPromptPending = true;
        renderPlaylistsView();
        maybeOpenEmptyPlaylistCreateModal();
    } else if (tabName === 'livePlaylists') {
        if (mainHeader) mainHeader.style.display = 'none';
        document.getElementById('viewLivePlaylists').classList.add('active');
        renderLivePlaylistsView();
    } else if (tabName === 'settings') {
        if (mainHeader) mainHeader.style.display = 'none';
        document.getElementById('viewSettings').classList.add('active');
        const navBtn = document.getElementById('navProfileBtn');
        if (navBtn) navBtn.classList.add('active');
        closeNotificationsSubView();
        renderSettingsView();
    } else if (tabName === 'tuner') {
        if (mainHeader) mainHeader.style.display = 'none';
        document.getElementById('viewTuner').classList.add('active');
    }
}

function openNotificationsSubView() {
    document.getElementById('mainSettingsContainer').style.display = 'none';
    document.getElementById('subViewNotifications').classList.add('active');
    markNotificationsAsRead();
}

function closeNotificationsSubView() {
    document.getElementById('mainSettingsContainer').style.display = 'block';
    document.getElementById('subViewNotifications').classList.remove('active');
}

function checkNewSongsNotification() {
    if (!songsList || songsList.length === 0) return;
    const lastChecked = localStorage.getItem('last_seen_song_time') || 0;
    
    const newSongs = songsList.filter(s => s.createdAt && s.createdAt.seconds > lastChecked);
    
    const badge = document.getElementById('settingsNotifBadge');
    if (newSongs.length > 0) {
        if(badge) {
            badge.innerText = `${newSongs.length} ថ្មី`;
            badge.style.display = 'inline-block';
        }
    } else {
        if(badge) badge.style.display = 'none';
    }
}

function markNotificationsAsRead() {
    if (songsList && songsList.length > 0 && songsList[0].createdAt) {
        localStorage.setItem('last_seen_song_time', songsList[0].createdAt.seconds);
        const badge = document.getElementById('settingsNotifBadge');
        if(badge) badge.style.display = 'none';
    }
}

function setupIntersectionObserver() {
    const options = { root: null, rootMargin: '200px', threshold: 0.1 };
    scrollObserver = new IntersectionObserver((entries) => {
        if (entries[0].isIntersecting && !isLoadingMore && isDataLoaded) {
            loadMoreChunks();
        }
    }, options);
}

function observeSentinel() {
    const sentinel = document.getElementById('scrollSentinel');
    if (sentinel && scrollObserver) {
        scrollObserver.disconnect();
        scrollObserver.observe(sentinel);
    }
}

function getSkeletonHTML(count = 6) {
    return Array(count).fill(
        `
        <div class="skeleton-card">
            <div class="skeleton-img shimmer-effect"></div>
            <div class="skeleton-info">
                <div class="skeleton-line shimmer-effect"></div>
                <div class="skeleton-line short shimmer-effect"></div>
                <div class="skeleton-btns">
                    <div class="skeleton-btn shimmer-effect"></div>
                    <div class="skeleton-btn shimmer-effect"></div>
                </div>
            </div>
        </div>
        `
    ).join('');
}

function loadMoreChunks() {
    if (displayedItemCount >= currentFilteredSongs.length) return;
    isLoadingMore = true;

    const grid = document.getElementById('songGrid');
    
    const skeletonContainer = document.createElement('div');
    skeletonContainer.id = 'loadingSpinner';
    skeletonContainer.style.display = 'contents';
    skeletonContainer.innerHTML = getSkeletonHTML(4);
    
    const sentinel = document.getElementById('scrollSentinel');
    if(sentinel) grid.insertBefore(skeletonContainer, sentinel);
    else grid.appendChild(skeletonContainer);

    setTimeout(() => {
        const oldItemCount = displayedItemCount; // កត់ត្រាចំនួនចាស់
        displayedItemCount += CHUNK_SIZE;
        renderSongsListOnly(true, oldItemCount); // បោះតម្លៃ true ដើម្បប្រាប់ថាជាការ Append
        isLoadingMore = false;
    }, 500);
}

function saveSongsToIndexedDB(songs) {
    if (!dbIndexed) return;
    const tx = dbIndexed.transaction('offlineSongs', 'readwrite');
    const store = tx.objectStore('offlineSongs');
    store.clear();
    songs.forEach(song => store.put(song));
    setTimeout(updateOfflineStorageSummary, 300);
}

function applySongChangesToIndexedDB(changes, hasSongCountChange = false) {
    if (!dbIndexed || changes.length === 0) return;
    const tx = dbIndexed.transaction('offlineSongs', 'readwrite');
    const store = tx.objectStore('offlineSongs');
    changes.forEach(change => {
        if (change.type === 'put') store.put(change.song);
        else store.delete(change.id);
    });
    tx.onerror = () => console.error('Unable to sync song changes to IndexedDB:', tx.error);
    if (hasSongCountChange) setTimeout(updateOfflineStorageSummary, 300);
}

function loadSongsFromIndexedDB() {
    return new Promise((resolve, reject) => {
        if (!dbIndexed) return resolve([]);
        const tx = dbIndexed.transaction('offlineSongs', 'readonly');
        const store = tx.objectStore('offlineSongs');
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject([]);
    });
}

async function fetchAllSongsSilently(source = 'default', refreshViewId = null) {
    const isScopedRefresh = refreshViewId === 'viewHome' || refreshViewId === 'viewSongs';
    const isRefreshViewStillActive = () => {
        if (!isScopedRefresh) return true;
        const view = document.getElementById(refreshViewId);
        return Boolean(view && view.classList.contains('active'));
    };
    const renderRefreshedView = () => {
        if (!isScopedRefresh || !isRefreshViewStillActive()) return;
        if (refreshViewId === 'viewHome') renderHomeView();
        else renderSongs();
    };

    songsLoadError = false;
    isDataLoaded = songsList.length > 0;
    if (!isScopedRefresh) {
        renderHomeView();
        renderSongsListOnly();
    }
    try {
        const query = db.collection("songs").orderBy("createdAt", "desc");
        const snapshot = source === 'server'
            ? await query.get({ source: 'server' })
            : await query.get();
        songsList = [];
        snapshot.forEach((doc) => {
            const data = doc.data();
            songsList.push({
                id: doc.id,
                ...data,
                createdAt: normalizeFirestoreTimestamp(data.createdAt),
                updatedAt: normalizeFirestoreTimestamp(data.updatedAt)
            });
        });
        songsLoadError = false;
        isDataLoaded = true;
        if (!snapshot.metadata.fromCache) {
            firestoreReachable = true;
            localStorage.setItem('songs_last_synced_at', String(Date.now()));
            if (!isScopedRefresh || isRefreshViewStillActive()) updateOnlineStatus();
        }
        if (isScopedRefresh) {
            renderRefreshedView();
        } else {
            renderSongs();
            renderHomeView();
        }
        updateTotalSongCount();
        saveSongsToIndexedDB(songsList);
        checkNewSongsNotification();
        if (typeof refreshLivePlaylistSourceData === 'function') refreshLivePlaylistSourceData();
        return true;
    } catch (err) {
        console.error("Firebase Songs Fetch Error:", err);
        firestoreReachable = false;
        if (!isScopedRefresh || isRefreshViewStillActive()) updateOnlineStatus();
        songsLoadError = true;
        isDataLoaded = true;
        if (typeof refreshLivePlaylistSourceData === 'function') refreshLivePlaylistSourceData();
        if (isScopedRefresh) {
            if (isRefreshViewStillActive()) {
                if (refreshViewId === 'viewHome') {
                    renderHomeView();
                } else {
                    const grid = document.getElementById('songGrid');
                    if (grid && songsList.length === 0) renderSongsLoadError(grid);
                    else if (songsList.length > 0) renderSongs();
                }
            }
        } else {
            renderHomeView();
            const grid = document.getElementById('songGrid');
            if (grid && songsList.length === 0) {
                renderSongsLoadError(grid);
            } else if (songsList.length > 0) {
                renderSongs();
            }
        }
        return false;
    }
}

function renderSongsLoadError(grid) {
    if (!grid) return;
    grid.innerHTML = `<div class="empty-state data-load-error">
        <i class="fa-solid fa-wifi empty-icon"></i>
        <div class="empty-title">មិនអាចទាញយកទិន្នន័យបានទេ</div>
        <div class="empty-desc">សូមពិនិត្យការតភ្ជាប់អ៊ីនធឺណិត រួចសាកម្តងទៀត។</div>
        <button type="button" class="data-retry-button" onclick="retrySongsLoad()">
            <i class="fa-solid fa-arrow-rotate-right"></i> ព្យាយាមម្ដងទៀត
        </button>
    </div>`;
}

async function retrySongsLoad() {
    songsLoadError = false;
    isDataLoaded = songsList.length > 0;
    renderHomeView();
    renderSongsListOnly();
    const loaded = await fetchAllSongsSilently('server');
    if (!loaded) showToast('មិនអាចទាញទិន្នន័យពី Server បានទេ សូមសាកម្ដងទៀត', 'warning');
}

async function fetchAllSongsWithProgress() {
    const fetchBtn = document.getElementById('fetchAllBtn');
    const fetchIcon = document.getElementById('fetchIcon');
    const percentLabel = document.getElementById('progressPercent');

    fetchBtn.disabled = true;
    percentLabel.style.display = 'block';
    percentLabel.innerText = '0%';
    fetchIcon.className = 'fa-solid fa-spinner fa-spin';

    try {
        // ១. ទាញយកទិន្នន័យពី Firebase
        const snapshot = await db.collection("songs").orderBy("createdAt", "desc").get();
        songsList = [];
        let imageUrlsToCache = [];

        snapshot.forEach((doc) => {
            const data = doc.data();
            const song = { 
                id: doc.id, 
                ...data, 
                createdAt: normalizeFirestoreTimestamp(data.createdAt),
                updatedAt: normalizeFirestoreTimestamp(data.updatedAt)
            };
            songsList.push(song);

            // ប្រមូល URL រូបភាពសម្រាប់ទាញយកទុក (មិនខ្វល់ពី Audio ទេ)
            const imageUrl = safeHttpUrl(song.imageUrl);
            if (imageUrl) imageUrlsToCache.push(imageUrl);
        });

        // ២. រក្សាទុកអត្ថបទចូល IndexedDB
        saveSongsToIndexedDB(songsList);

        // ៣. ទាញយករូបភាពចូល Cache Storage
        if ('caches' in window && imageUrlsToCache.length > 0) {
            const cache = await caches.open('SongApp-Image-Cache-v1');
            let loadedImages = 0;
            let totalImages = imageUrlsToCache.length;

            for (const url of imageUrlsToCache) {
                try {
                    // ទាញយករូបភាពពី Server (ប្រើ mode: 'cors' សម្រាប់ Cloudinary/Firebase)
                    const response = await fetch(url, { mode: 'cors' });
                    if (response.ok) {
                        await cache.put(url, response);
                    }
                } catch (err) {
                    console.warn('មិនអាចទាញយករូបភាព៖', url);
                }
                
                loadedImages++;
                // បង្ហាញភាគរយពិតប្រាកដ
                let progress = Math.round((loadedImages / totalImages) * 100);
                percentLabel.innerText = progress + '%';
            }
        } else {
            percentLabel.innerText = '100%';
        }

        isDataLoaded = true;
        updateOfflineStorageSummary();
        renderSongs();
        updateTotalSongCount();
        checkNewSongsNotification();

        setTimeout(() => markFetchCompleted(), 300);
        vibratePhone(100);
        showToast('ទាញយកអត្ថបទ និងរូបភាពរួចរាល់', 'success');

    } catch (err) {
        console.error(err);
        fetchBtn.disabled = false;
        percentLabel.style.display = 'none';
        fetchIcon.className = 'fa-solid fa-cloud-arrow-down';
        showToast('បរាជ័យក្នុងការទាញយក', 'error');
    }
}

function markFetchCompleted() {
    const fetchBtn = document.getElementById('fetchAllBtn');
    const fetchIcon = document.getElementById('fetchIcon');
    const percentLabel = document.getElementById('progressPercent');
    fetchBtn.disabled = false; fetchBtn.classList.add('completed'); fetchIcon.className = 'fa-solid fa-circle-check'; percentLabel.style.display = 'none';
}

function listenToAuth() {
    auth.onAuthStateChanged((user) => {
        currentUser = user;
        playlistDataReady = !user;
        playlistDataLoadFailed = false;
        if (user) {
            const email = (user.email || '').trim().toLowerCase();

            if (ADMIN_EMAILS.has(email)) {
                isAdmin = true;
                isEditor = true;
            } else if (EDITOR_EMAILS.has(email)) {
                isAdmin = false;
                isEditor = true;
            } else {
                isAdmin = false;
                isEditor = false;
            }
            updateUIRoles();

            db.collection("users").doc(user.uid).get().then((doc) => {
                if (doc.exists) { 
                    const userData = doc.data(); 
                    if (userData.playlists && isStoredPlaylistMap(userData.playlists)) {
                        playlists = Object.assign({}, playlists, userData.playlists);
                        writeStoredJson('user_playlists', playlists);
                        renderPlaylistsView();
                        renderSongsListOnly();
                    } else if (userData.playlists) {
                        console.error('Ignoring invalid cloud playlist data for the signed-in user.');
                        showToast('ទិន្នន័យ Playlist លើ Cloud មិនត្រឹមត្រូវទេ', 'warning');
                    } else {
                        syncPlaylistsToCloud();
                    }
                }
                playlistDataReady = true;
                if (typeof refreshLivePlaylistSourceData === 'function') refreshLivePlaylistSourceData();
                renderPlaylistsView();
                maybeOpenEmptyPlaylistCreateModal();
            }).catch((error) => {
                console.error('Unable to load user data:', error);
                playlistDataReady = true;
                playlistDataLoadFailed = true;
                if (typeof refreshLivePlaylistSourceData === 'function') refreshLivePlaylistSourceData();
                renderPlaylistsView();
                showToast('មិនអាចទាញយក Playlist ពី Cloud បានទេ', 'warning');
            });

        } else { 
            isAdmin = false; 
            isEditor = false; 
            updateUIRoles(); 
            maybeOpenEmptyPlaylistCreateModal();
        }
    });
}

function updateUIRoles() {
    const body = document.getElementById('bodyContainer');
    if (isEditor) {
        body.classList.add('editor-authorized'); 
    } else {
        body.classList.remove('editor-authorized');
    }
    if (isAdmin) {
        body.classList.add('admin-authorized');
    } else {
        body.classList.remove('admin-authorized');
    }
    
    if (document.getElementById('viewSettings').classList.contains('active')) renderSettingsView();
    renderSongsListOnly();
    if (typeof updateLivePlaylistRoleUI === 'function') updateLivePlaylistRoleUI();
    
    const viewHome = document.getElementById('viewHome');
    if (viewHome && viewHome.classList.contains('active')) {
        renderHomeView();
    }
}

function listenToAlbums() {
    db.collection("albums").onSnapshot((snapshot) => {
        const list = [];
        snapshot.forEach((doc) => list.push(doc.data().name));
        if (list.length > 0) customAlbums = Array.from(new Set(['ទំនុកដំកើង', 'ទំនុកខ្មែរបរិសុទ្ធ', ...list]));
        populateAlbumDropdowns();
    });
}

function populateAlbumDropdowns() {
    const options = customAlbums.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('');
    ['songAlbumSelect', 'batchAlbumSelect', 'editSongAlbumSelect'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = options;
    });
}

function getSongCover(song) {
    if (song) {
        const imageUrl = safeImageUrl(song.imageUrl);
        if (imageUrl) return imageUrl;
    }
    return 'https://via.placeholder.com/600x800?text=Song';
}

function getRecentHistorySongs(limit = 6) {
    const ids = readStoredJson('recent_history', [], isStoredStringArray);
    const ordered = ids.map(id => songsList.find(s => s.id === id)).filter(Boolean);
    return ordered.slice(0, limit);
}

function recordSongInRecentHistory(songId) {
    let history = readStoredJson('recent_history', [], isStoredStringArray);
    history = history.filter(id => id !== songId);
    history.unshift(songId);
    if (history.length > 15) history.pop();
    writeStoredJson('recent_history', history);
    renderHomeView();
}

function getCardThumbnailHTML(song, isSmall = false) {
    const imageUrl = song ? safeImageUrl(song.imageUrl) : '';
    if (imageUrl) {
        return `<img src="${escapeHtml(imageUrl)}" alt="" loading="lazy">`;
    } else if (song && song.lyrics) {
        if (isSmall) {
            return `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; background:linear-gradient(135deg, var(--primary), #4f46e5); color:white; font-size:1.2rem;"><i class="fa-solid fa-music"></i></div>`;
        } else {
            const previewText = escapeHtml(song.lyrics.replace(/\[.*?\]/g, '').trim());
            return `<div class="song-card-lyrics-preview">
                <span class="song-card-lyrics-label"><i class="fa-solid fa-music" aria-hidden="true"></i> អត្ថបទចម្រៀង</span>
                <div class="song-card-lyrics-text">${previewText}</div>
                <span class="song-card-lyrics-hint">ចុចដើម្បីអានអត្ថបទពេញ</span>
            </div>`;
        }
    }
    return `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; background:var(--bg); color:var(--primary); font-size: ${isSmall ? '1.2rem' : '2rem'};"><i class="fa-solid fa-music"></i></div>`;
}

function getSundaysInCurrentMonth() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    let sundays = 0;
    for (let day = 1; day <= 31; day++) {
        const d = new Date(year, month, day);
        if (d.getMonth() !== month) break; 
        if (d.getDay() === 0) sundays++;   
    }
    return sundays;
}

function checkAndResetMonthlySetlists() {
    if (!isEditor) return;

    const khmerNums = ['១', '២', '៣', '៤', '៥']; 
    const now = new Date();
    const currentMonthStr = `\({now.getFullYear()}-\){now.getMonth()}`;
    const lastMonthStr = localStorage.getItem('admin_last_setlist_month');
    
    let hasChanges = false;
    let newSetlists = {}; 
    const totalSundays = getSundaysInCurrentMonth();
    
    let expectedKeys = [];
    for (let i = 1; i <= totalSundays; i++) {
        expectedKeys.push(`សប្តាហ៍ទី${khmerNums[i-1]}`);
    }

    let isNewMonth = (lastMonthStr !== currentMonthStr);

    if (isNewMonth) {
        expectedKeys.forEach(key => {
            newSetlists[key] = [];
        });
        hasChanges = true;
    } else {
        expectedKeys.forEach(key => {
            if (globalSetlists[key]) {
                newSetlists[key] = globalSetlists[key];
            } else {
                newSetlists[key] = [];
                hasChanges = true;
            }
        });
    }

    const currentKeys = Object.keys(globalSetlists);
    const hasExtraKeys = currentKeys.some(key => !expectedKeys.includes(key));
    if (hasExtraKeys) hasChanges = true;

    if (hasChanges) {
        db.collection("public_settings").doc("setlists").set(newSetlists).then(() => {
            localStorage.setItem('admin_last_setlist_month', currentMonthStr);
        }).catch(err => {
            console.error("Setlist update error:", err);
        });
    } else {
        localStorage.setItem('admin_last_setlist_month', currentMonthStr);
    }
}

function renderHomeView() {
    const continueList = document.getElementById('homeContinueList');
    const setlistList = document.getElementById('homeSetlistList');
    const christmasList = document.getElementById('christmasSongsList');
    const historyAction = document.getElementById('homeHistoryAction');
    
    if (!songsList || songsList.length === 0) {
        if (!isDataLoaded && !songsLoadError) {
            const loadingHTML = `<div class="home-loading-state" aria-label="កំពុងទាញយកបទចម្រៀង">
                <div class="home-loading-card shimmer-effect"></div>
                <div class="home-loading-card shimmer-effect"></div>
                <div class="home-loading-card shimmer-effect"></div>
            </div>`;
            if (continueList) continueList.innerHTML = loadingHTML;
            if (setlistList) setlistList.innerHTML = loadingHTML;
            if (christmasList) christmasList.innerHTML = loadingHTML;
        } else {
            const errorHTML = `<div class="home-empty-inline home-load-error">
                <i class="fa-solid fa-wifi"></i>
                <span>មិនអាចទាញយកបទចម្រៀងបានទេ</span>
                <button type="button" class="home-retry-btn" onclick="retrySongsLoad()">ព្យាយាមម្ដងទៀត</button>
            </div>`;
            if (continueList) continueList.innerHTML = errorHTML;
            if (setlistList) setlistList.innerHTML = errorHTML;
            if (christmasList) christmasList.innerHTML = errorHTML;
        }
        if (historyAction) historyAction.style.display = 'none';
        return;
    }

    if (christmasList) {
        const christmasSongs = songsList.filter(isChristmasSong).slice(0, 6);
        christmasList.innerHTML = christmasSongs.length
            ? christmasSongs.map(song => {
                const imageUrl = safeImageUrl(song.imageUrl);
                const coverHtml = imageUrl
                    ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(song.title || 'បទចម្រៀង')}" loading="lazy">`
                    : '<div class="fallback-cover"><i class="fa-solid fa-music"></i></div>';
                return `
                <div class="modern-square-card" onclick="openFullScreenModal('${escapeHtml(song.id)}')">
                    <div class="modern-card-img-wrapper square">
                        ${coverHtml}
                        <button class="modern-play-btn" onclick="playFloatingAudio('${escapeHtml(song.id)}', event)" aria-label="ចាក់ ${escapeHtml(song.title || 'បទចម្រៀង')}"><i class="fa-solid fa-play"></i></button>
                    </div>
                    <div class="modern-card-info">
                        <div class="modern-card-text">
                            <strong>${escapeHtml(song.title || 'បទចម្រៀង')}</strong>
                            <span>${escapeHtml(song.artist || 'មិនស្គាល់')}</span>
                        </div>
                    </div>
                </div>`;
            }).join('')
            : `<div class="home-empty-inline" style="width:100%;">មិនទាន់រកឃើញបទដែលមានពាក្យ Christmas ឬ ណូអែល ក្នុងចំណងជើង ឬអាល់ប៊ុមទេ។ <button class="home-retry-btn" onclick="switchTab('songs')">មើលបទទាំងអស់</button></div>`;
    }

    const history = getRecentHistorySongs(6);
    if (continueList) {
        if (history.length === 0) {
            continueList.innerHTML = `
                <div class="home-empty-inline home-history-empty">
                    <span>មិនទាន់មានប្រវត្តិស្តាប់ទេ</span>
                    <button class="home-retry-btn" onclick="switchTab('songs', 'home'); setQuickFilter('RECENT', null)">ស្វែងរកបទថ្មី</button>
                </div>`;
            if (historyAction) historyAction.style.display = 'none';
        } else {
            if (historyAction) historyAction.style.display = '';
            continueList.innerHTML = history.map(song => {
            const inFav = (playlists['Favorite'] || []).includes(song.id);
            let coverHtml = '';
            const imageUrl = safeImageUrl(song.imageUrl);
            if (imageUrl) {
                coverHtml = `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(song.title)}" loading="lazy">`;
            } else {
                coverHtml = `<div class="fallback-cover"><i class="fa-solid fa-music"></i></div>`;
            }
            return `
            <div class="modern-landscape-card" onclick="openFullScreenModal('${escapeHtml(song.id)}')">
                <div class="modern-card-img-wrapper landscape">
                    ${coverHtml}
                    <!-- ប៊ូតុង Play តូចនៅមុំខាងឆ្វេង -->
                    <button class="modern-play-btn" onclick="playFloatingAudio('${escapeHtml(song.id)}', event)"><i class="fa-solid fa-play"></i></button>
                </div>
                <div class="modern-card-info">
                    <div class="modern-card-text">
                        <strong>${escapeHtml(song.title || 'បទចម្រៀង')}</strong>
                        <span>${escapeHtml(song.artist || 'មិនស្គាល់')}</span>
                    </div>
                    <button class="modern-heart-btn ${inFav ? 'active' : ''}" onclick="toggleFavorite('${escapeHtml(song.id)}', event)">
                        <i class="${inFav ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
                    </button>
                </div>
            </div>`;
            }).join('');
        }
    }

    if (setlistList) {
        const totalSundays = getSundaysInCurrentMonth();
        const khmerNums = ['១', '២', '៣', '៤', '៥']; 
        const weeks = [];
        for (let i = 1; i <= totalSundays; i++) {
            weeks.push(`សប្តាហ៍ទី${khmerNums[i-1]}`);
        }
        if (!globalSetlists) globalSetlists = {};

        // រូបភាពជំនួសសម្រាប់ Setlist (Random)
        const genericImages = [
            "https://lh3.googleusercontent.com/d/18AIuYlcZ16nBkcnNdjfg-q1TXBWvpZlJ",
            "https://lh3.googleusercontent.com/d/1EMRwJM4HMRmtioSp0Zsy-Vu8qFQhIJUB",
            "https://lh3.googleusercontent.com/d/1U5WYEYYJ6r9ZD9T4C0qBpU1SvZXrBTtQ",
            "https://lh3.googleusercontent.com/d/1Bd0FVs00khBVM9qlhz4z7aWz9XUCEFh4",
            "https://lh3.googleusercontent.com/d/1JY-gKNv73mJocbJ0bWBBnQRjUY3bbBmI"
        ];

        const songIds = new Set(songsList.map(song => song.id));
        setlistList.innerHTML = weeks.map(week => {
            const index = weeks.indexOf(week);
            const count = (globalSetlists[week] || []).filter(songId => songIds.has(songId)).length;
            const hasSongs = count > 0;
            const imgUrl = genericImages[index % genericImages.length];
            return `
            <div class="modern-square-card ${hasSongs ? '' : 'is-empty'}" data-setlist-week="${escapeHtml(week)}" ${hasSongs ? 'onclick="filterBySetlist(this.dataset.setlistWeek)"' : ''}>
                <div class="modern-card-img-wrapper square">
                    <img src="${imgUrl}" alt="${escapeHtml(week)}" loading="lazy">
                    <div class="modern-play-btn"><i class="fa-solid ${hasSongs ? 'fa-list' : 'fa-calendar-minus'}"></i></div>
                </div>
                <div class="modern-card-info">
                    <div class="modern-card-text">
                        <strong>${escapeHtml(week)}</strong>
                        <span>${hasSongs ? `${count} បទចម្រៀង` : 'មិនទាន់មានបទ'}</span>
                    </div>
                    ${hasSongs ? `<button class="modern-heart-btn" onclick="event.stopPropagation(); filterBySetlist(this.closest('.modern-square-card').dataset.setlistWeek)" aria-label="មើល ${escapeHtml(week)}"><i class="fa-solid fa-arrow-right"></i></button>` : ''}
                </div>
            </div>`;
        }).join('');
    }
}

function isChristmasSeason(date = new Date()) {
    return date.getMonth() === 11;
}

function isChristmasSong(song) {
    const searchableText = [song.title, song.artist, song.album]
        .map(value => String(value || '').toLocaleLowerCase())
        .join(' ');
    const keywords = [
        'christmas',
        'xmas',
        'noel',
        'ណូអែល',
        'បុណ្យណូអែល',
        'កំណើតព្រះយេស៊ូវ',
        'ព្រះយេស៊ូវប្រសូត',
        'ព្រះគ្រីស្ទប្រសូត'
    ];
    return keywords.some(keyword => searchableText.includes(keyword));
}

function browseChristmasSongs() {
    if (!isChristmasSeason()) {
        switchTab('songs');
        return;
    }

    const searchInput = document.getElementById('searchInput');
    const clearSearchBtn = document.getElementById('clearSearchBtn');
    if (searchInput) searchInput.value = '';
    if (clearSearchBtn) clearSearchBtn.style.display = 'none';
    hideSearchDropdown();

    currentFilterType = 'CHRISTMAS';
    currentFilterValue = 'CHRISTMAS';
    switchTab('songs', 'home');
    document.getElementById('sectionTitleText').innerText = 'ចម្រៀងបុណ្យណូអែល';
    document.getElementById('currentAlbumSubtitle').innerHTML = '';
    toggleFilterUI(true);
    renderSongs();
}




function handleDragStart(e, songId) {
    dragSrcId = songId;
    e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => e.target.classList.add('dragging'), 50);
}
function handleDragOver(e) {
    e.preventDefault(); 
    e.dataTransfer.dropEffect = 'move';
    const card = e.target.closest('.song-card');
    if(card) {
        document.querySelectorAll('.song-card').forEach(c => c.classList.remove('drag-over'));
        card.classList.add('drag-over');
    }
    return false;
}
function handleDragEnd(e) {
    e.target.classList.remove('dragging');
    document.querySelectorAll('.song-card').forEach(c => c.classList.remove('drag-over'));
}
async function handleDrop(e, targetSongId) {
    e.stopPropagation();
    document.querySelectorAll('.song-card').forEach(c => c.classList.remove('drag-over'));
    
    if (dragSrcId && dragSrcId !== targetSongId) {
        if (currentFilterType === 'PLAYLIST') {
            const pName = currentFilterValue;
            const list = playlists[pName];
            const fromIdx = list.indexOf(dragSrcId);
            const toIdx = list.indexOf(targetSongId);
            if (fromIdx > -1 && toIdx > -1) {
                list.splice(fromIdx, 1);
                list.splice(toIdx, 0, dragSrcId);
                writeStoredJson('user_playlists', playlists);
                vibratePhone(50);
                syncPlaylistsToCloud();
                renderSongs();
            }
        } else if (currentFilterType === 'SETLIST' && isEditor) {
            const week = currentFilterValue;
            const list = globalSetlists[week] || [];
            const reorderedList = [...list];
            const fromIdx = reorderedList.indexOf(dragSrcId);
            const toIdx = reorderedList.indexOf(targetSongId);
            if (fromIdx > -1 && toIdx > -1) {
                reorderedList.splice(fromIdx, 1);
                reorderedList.splice(toIdx, 0, dragSrcId);
                const updatedSetlists = { ...globalSetlists, [week]: reorderedList };
                try {
                    await db.collection("public_settings").doc("setlists").set(updatedSetlists, { merge: true });
                    globalSetlists = updatedSetlists;
                    vibratePhone(50);
                    renderSongs();
                } catch (error) {
                    console.error('Unable to reorder setlist songs:', error);
                    showToast(`ប្តូរលំដាប់បទមិនបាន៖ ${error.message}`, 'error');
                }
            }
        }
    }
    return false;
}    

function toggleSongMenu(event, songId) {
    event.stopPropagation();
    document.querySelectorAll('.card-dropdown').forEach(el => {
        if(el.id !== `dropdown-${songId}`) el.classList.remove('show');
    });
    const menu = document.getElementById(`dropdown-${songId}`);
    if(menu) menu.classList.toggle('show');
}

function renderAlbumsView() {
    const grid = document.getElementById('albumsGrid'); if (!grid) return;

    if (!isDataLoaded) {
        grid.innerHTML = getCollectionSkeletonHTML(8);
        return;
    }

    if (customAlbums.length === 0) {
        grid.innerHTML = '<div class="albums-empty"><i class="fa-regular fa-images" aria-hidden="true"></i><p>មិនទាន់មានអាល់ប៊ុមនៅឡើយទេ</p></div>';
        return;
    }

    grid.innerHTML = customAlbums.map(album => {
        const count = songsList.filter(s => s.album === album).length;
        const isDefault = (album === 'ទំនុកដំកើង' || album === 'ទំនុកខ្មែរបរិសុទ្ធ');

        return `
            <article class="album-cover-card" data-album-card data-album-name="${escapeHtml(album)}">
                <button class="album-cover-open" type="button" onclick="filterByAlbum(this.closest('[data-album-card]').dataset.albumName)" aria-label="បើកអាល់ប៊ុម ${escapeHtml(album)}">
                    <span class="album-cover-art" aria-hidden="true">
                        <span class="album-cover-mark"><i class="fa-solid fa-music"></i></span>
                        <span class="album-cover-kicker">អាល់ប៊ុមចម្រៀង</span>
                        <span class="album-cover-title">${escapeHtml(album)}</span>
                    </span>
                    <span class="album-cover-meta">
                        <span class="album-cover-name" title="${escapeHtml(album)}">${escapeHtml(album)}</span>
                        <span class="album-cover-count">${count} បទ</span>
                    </span>
                </button>
                ${!isDefault && isEditor ? `<button class="album-cover-delete" type="button" onclick="deleteAlbum(event, this.closest('[data-album-card]').dataset.albumName)" aria-label="លុបអាល់ប៊ុម ${escapeHtml(album)}" title="លុបអាល់ប៊ុម"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>` : ''}
            </article>`;
    }).join('');
}

function renderPlaylistsView() {
    const grid = document.getElementById('playlistsGrid');
    if (!grid) return;

    const createButton = document.getElementById('createPlaylistButton');
    const customKeys = Object.keys(playlists).filter(k => k !== 'Favorite');
    if (createButton) createButton.hidden = customKeys.length === 0;

    if (!isDataLoaded) {
        grid.innerHTML = getCollectionSkeletonHTML(6);
        return;
    }

    if (customKeys.length === 0) { 
        grid.innerHTML = `
            <div class="empty-state" style="margin-top: 30px; grid-column: 1 / -1;">
                <i class="fa-regular fa-folder-open empty-icon" style="font-size: 3.5rem; margin-bottom: 10px;"></i>
                <div class="empty-title" style="font-size: 1.1rem;">ពុំទាន់មាន Playlist ទេ</div>
                <div class="empty-desc" style="font-size: 0.85rem;">បង្កើត Playlist ដើម្បីរៀបចំបទចម្រៀងសម្រាប់ការថ្វាយបង្គំ។</div>
                <button class="empty-action-button empty-playlist-create-button" type="button" onclick="openCreatePlaylistModal()">
                    <i class="fa-solid fa-plus" aria-hidden="true"></i> បង្កើត Playlist ថ្មី
                </button>
            </div>`; 
        return; 
    }
    
    grid.innerHTML = customKeys.map(pName => {
        const count = (playlists[pName] || []).length;
        
        return `
            <div class="folder-card" data-playlist-name="${escapeHtml(pName)}" onclick="selectPlaylistCard(this.dataset.playlistName)">
                <button class="folder-delete-btn" onclick="deletePlaylist(event, this.parentElement.dataset.playlistName)"><i class="fa-solid fa-trash"></i></button>
                <div class="folder-icon-wrapper">
                    <i class="fa-solid fa-list-ul"></i>
                </div>
                <div class="folder-name" title="${escapeHtml(pName)}">${escapeHtml(pName)}</div>
                <div class="folder-count">${count} បទ</div>
            </div>`;
    }).join('');
}

function maybeOpenEmptyPlaylistCreateModal() {
    if (!playlistCreationPromptPending || !playlistDataReady || playlistDataLoadFailed || hasAutoPromptedPlaylistCreation) return;

    const view = document.getElementById('viewPlaylists');
    if (!view || !view.classList.contains('active')) return;

    playlistCreationPromptPending = false;
    if (Object.keys(playlists).some(name => name !== 'Favorite')) return;

    hasAutoPromptedPlaylistCreation = true;
    openCreatePlaylistModal();
}

function renderSettingsView() {
    const accountContainer = document.getElementById('settingsAccountArea'); 
    const authBottomContainer = document.getElementById('bottomAuthArea');
    const notifContainer = document.getElementById('settingsNotificationsList');
    if (!accountContainer || !authBottomContainer || !notifContainer) return;

    if (currentUser) {
        accountContainer.innerHTML = `
            <div style="display:flex; align-items:center; gap:12px; padding: 14px 16px;">
                <img src="${escapeHtml(safeImageUrl(currentUser.photoURL) || 'https://via.placeholder.com/100')}" style="width:50px; height:50px; border-radius:50%; object-fit:cover; border:2px solid var(--primary);" alt="User">
                <div>
                    <div style="font-size:0.95rem; font-weight:700; color:var(--text);">${escapeHtml(currentUser.displayName || 'អ្នកប្រើប្រាស់')}</div>
                    <div style="font-size:0.75rem; color:var(--text-muted);">${escapeHtml(currentUser.email || '')}</div>
                    <span style="display:inline-block; font-size:0.68rem; color:#16a34a; font-weight:700; margin-top:2px;">${isAdmin ? '👑 Admin' : (isEditor ? '✏️ Editor' : '👤 សមាជិក')}</span>
                </div>
            </div>
        `;
        authBottomContainer.innerHTML = `
            <button class="settings-card settings-item danger" style="width:100%; justify-content:center; padding: 16px; margin-bottom: 0;" onclick="handleLogout()">
                <div class="settings-item-left"><i class="fa-solid fa-right-from-bracket"></i> ចាកចេញ (Logout)</div>
            </button>
        `;
    } else {
        accountContainer.innerHTML = `
            <div style="padding: 16px; text-align: center; color: var(--text-muted); font-size: 0.85rem;">
                អ្នកមិនទាន់បានចូលប្រព័ន្ធទេ
            </div>
        `;
        authBottomContainer.innerHTML = `
            <button class="settings-card settings-item" style="width:100%; justify-content:center; color: var(--primary); padding: 16px; margin-bottom: 0;" onclick="handleGoogleLogin()">
                <div class="settings-item-left"><i class="fa-brands fa-google"></i> Login Email </div>
            </button>
        `;
    }

    if (songsList && songsList.length > 0) {
        const latestSongs = songsList.slice(0, 10);
        notifContainer.innerHTML = latestSongs.map(song => `
            <div class="settings-item" onclick="openFullScreenModal('${escapeHtml(song.id)}')">
                <div class="settings-item-left">
                    <i class="fa-solid fa-music" style="color: var(--primary);"></i>
                    <div>
                        <div style="font-weight: 600; font-size: 0.88rem;">${escapeHtml(song.title)}</div>
                        <div style="font-size: 0.72rem; color: var(--text-muted);">អាល់ប៊ុម៖ ${escapeHtml(song.album || 'ទូទៅ')}</div>
                    </div>
                </div>
                <i class="fa-solid fa-chevron-right" style="color: var(--border);"></i>
            </div>
        `).join('');
    } else {
        notifContainer.innerHTML = `<div style="padding: 14px 16px; font-size: 0.85rem; color: var(--text-muted); text-align: center;">គ្មានការជូនដំណឹងថ្មីទេ</div>`;
    }
}

async function clearOfflineData() {
    if(confirm('តើអ្នកពិតជាចង់លុបទិន្នន័យ និងរូបភាព Offline ទាំងអស់មែនទេ? (វានឹងមិនលុប Playlist របស់អ្នកឡើយ)')) {
        // លុបអត្ថបទពី IndexedDB
        if(dbIndexed) {
            const tx = dbIndexed.transaction('offlineSongs', 'readwrite');
            tx.objectStore('offlineSongs').clear();
        }
        
        // លុបរូបភាពពី Cache Storage
        if ('caches' in window) {
            await caches.delete('SongApp-Image-Cache-v1');
        }
        
        vibratePhone(50);
        updateOfflineStorageSummary();
        showToast('ជម្រះទិន្នន័យរួចរាល់', 'success', 'delete');
        setTimeout(() => window.location.reload(), 1000);
    }

}

function getCollectionSkeletonHTML(count = 6) {
    return Array(count).fill(`
        <div class="collection-skeleton" aria-hidden="true">
            <div class="collection-skeleton-cover shimmer-effect"></div>
            <div class="collection-skeleton-line shimmer-effect"></div>
            <div class="collection-skeleton-line short shimmer-effect"></div>
        </div>
    `).join('');
}

async function updateOfflineStorageSummary() {
    const countElement = document.getElementById('offlineStorageCount');
    const detailElement = document.getElementById('offlineStorageDetail');
    if (!countElement || !detailElement) return;

    try {
        const offlineSongs = await loadSongsFromIndexedDB();
        const estimate = navigator.storage && navigator.storage.estimate
            ? await navigator.storage.estimate()
            : null;
        const usageMb = estimate && estimate.usage
            ? Math.max(0.1, estimate.usage / 1024 / 1024)
            : 0;
        countElement.textContent = `${offlineSongs.length} បទបានរក្សាទុក`;
        detailElement.textContent = usageMb
            ? `ប្រើប្រាស់ទិន្នន័យប្រហែល ${usageMb.toFixed(1)} MB`
            : 'ទិន្នន័យអាចប្រើបានពេល Offline';
    } catch (error) {
        countElement.textContent = 'មិនអាចពិនិត្យទិន្នន័យបានទេ';
        detailElement.textContent = 'សាកម្តងទៀតពេលកម្មវិធីបើក';
    }
}

function openFullScreenModal(songId) {
    const songIndex = currentFilteredSongs.findIndex(s => s.id === songId); if (songIndex === -1) return;
    
    currentFullscreenIndex = songIndex; updateFullScreenContent(); 
    document.getElementById('fullScreenModal').classList.add('active');
    document.documentElement.classList.add('fullscreen-open');
    document.body.classList.add('fullscreen-open');
    history.pushState({ modal: true }, '', ''); // ចំណាំទុកក្នុងប្រវត្តិ ពេលបើក Modal
    requestWakeLock(); 
    document.body.classList.remove('no-scroll');
}

function closeFullScreenModalDirect() { 
    if (typeof closeLivePlaylistViewer === 'function') closeLivePlaylistViewer();
    document.getElementById('fullScreenModal').classList.remove('active'); 
    document.documentElement.classList.remove('fullscreen-open');
    document.body.classList.remove('fullscreen-open');
    resetZoomState(); 
    releaseWakeLock(); 
}

function slideFullScreen(direction, event) {
    if (event) event.stopPropagation();
    if (typeof handleLivePlaylistFullscreenSlide === 'function' && handleLivePlaylistFullscreenSlide(direction)) return;
    currentFullscreenIndex += direction;
    if (currentFullscreenIndex < 0) currentFullscreenIndex = currentFilteredSongs.length - 1;
    if (currentFullscreenIndex >= currentFilteredSongs.length) currentFullscreenIndex = 0;
    updateFullScreenContent();
    vibratePhone(30);
}

// =========================================
// មុខងារ Zoom និងអូសរូបភាព (Smooth & Native Feel)
// =========================================
let scale = 1, pointX = 0, pointY = 0, startX = 0, startY = 0;
let initialDist = 0, initialScale = 1, pinchStartX = 0, pinchStartY = 0;
let pinchOriginX = 0, pinchOriginY = 0;
let isDragging = false, isPinching = false, gestureWasPinch = false, lastTapTime = 0, animFrame = null;
let currentRotation = 0;
let appliedImageRotation = null;

function resetZoomState() { 
    scale = 1; pointX = 0; pointY = 0; 
    updateTransform(); 
}

// មុខងារទប់កុំឱ្យអូសរូបភាពចេញផុតពីកញ្ចក់អេក្រង់
function clampPan() {
    if (scale <= 1) { pointX = 0; pointY = 0; return; }
    
    const img = document.getElementById('fullScreenImg');
    const container = document.getElementById('fullScreenImgContainer');
    if (!img || !container) return;

    let imgWidth = img.clientWidth;
    let imgHeight = img.clientHeight;

    // គណនាទំហំឡើងវិញពេលរូបភាពត្រូវបង្វិល (Rotate)
    if (currentRotation === 90 || currentRotation === 270) {
        imgWidth = img.clientHeight;
        imgHeight = img.clientWidth;
    }

    const maxPanX = Math.max(0, (imgWidth * scale - container.clientWidth) / 2);
    const maxPanY = Math.max(0, (imgHeight * scale - container.clientHeight) / 2);

    pointX = Math.min(Math.max(pointX, -maxPanX), maxPanX);
    pointY = Math.min(Math.max(pointY, -maxPanY), maxPanY);
}

function updateTransform() {
    if (animFrame) return;
    animFrame = requestAnimationFrame(() => {
        animFrame = null;
        const img = document.getElementById('fullScreenImg');
        const container = document.getElementById('fullScreenImgContainer');
        
        if (img && container) {
            updateImageFit(img, container);
            clampPan(); // គណនាទប់រូបភាពកុំឱ្យលៀនចេញមុននឹងធ្វើចលនា
            img.style.transform = `translate3d(${pointX}px, ${pointY}px, 0px) scale(${scale}) rotate(${currentRotation}deg)`;
        }
    });
}

function updateImageFit(img, container) {
    if (appliedImageRotation === currentRotation) return;

    const cw = container.clientWidth - parseFloat(window.getComputedStyle(container).paddingLeft) * 2;
    const ch = container.clientHeight - parseFloat(window.getComputedStyle(container).paddingTop) * 2;

    if (currentRotation === 90 || currentRotation === 270) {
        img.style.maxWidth = `${ch}px`;
        img.style.maxHeight = `${cw}px`;
    } else {
        img.style.maxWidth = '100%';
        img.style.maxHeight = '100%';
    }

    appliedImageRotation = currentRotation;
}

function setImageTransition(enabled) {
    const img = document.getElementById('fullScreenImg');
    if (!img) return;

    img.style.transition = enabled
        ? 'transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1)'
        : 'none';
}

function rotateImage() {
    currentRotation += 90;
    if (currentRotation >= 360) currentRotation = 0;
    appliedImageRotation = null;
    updateTransform();
    if (currentRotation === 90 || currentRotation === 270) {
        showToast("ទម្រង់អានផ្តេក", "info");
    }
}

function initPinchToZoom() {
    const container = document.getElementById('fullScreenImgContainer'); 
    const img = document.getElementById('fullScreenImg');
    if (!container || !img) return;
    
    function getDistance(touches) { 
        return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY); 
    }
    function getMidpoint(touches) {
        return {
            x: (touches[0].clientX + touches[1].clientX) / 2,
            y: (touches[0].clientY + touches[1].clientY) / 2
        };
    }
    
    container.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) { 
            e.preventDefault(); // ទប់កុំឱ្យ Browser ធ្វើការ
            isPinching = true; 
            gestureWasPinch = true;
            isDragging = false; 
            initialDist = getDistance(e.touches); 
            initialScale = scale; // កត់ត្រាទំហំមុនពេលចាប់ផ្តើម Zoom
            const midpoint = getMidpoint(e.touches);
            const bounds = container.getBoundingClientRect();
            pinchStartX = midpoint.x - (bounds.left + bounds.width / 2);
            pinchStartY = midpoint.y - (bounds.top + bounds.height / 2);
            pinchOriginX = (pinchStartX - pointX) / scale;
            pinchOriginY = (pinchStartY - pointY) / scale;
            setImageTransition(false);
        } else if (e.touches.length === 1) { 
            if (scale > 1) { 
                isDragging = true; 
                startX = e.touches[0].clientX - pointX; 
                startY = e.touches[0].clientY - pointY; 
                setImageTransition(false);
            } else { 
                startX = e.touches[0].clientX; 
            } 
        }
    }, { passive: false }); // ដូរមក false ទើប preventDefault() ដើរ

    container.addEventListener('touchmove', (e) => {
        if (typeof isAutoScrolling !== 'undefined' && isAutoScrolling) { e.preventDefault(); return; }

        if (isPinching && e.touches.length === 2) { 
            e.preventDefault();
            const newDist = getDistance(e.touches); 
            if (initialDist > 0) { 
                // អនុញ្ញាតឱ្យ Zoom ធំបំផុតដល់ 5x (ច្បាស់ជាងមុន)
                scale = Math.min(Math.max(1, initialScale * (newDist / initialDist)), 5); 
                const midpoint = getMidpoint(e.touches);
                const bounds = container.getBoundingClientRect();
                pointX = midpoint.x - (bounds.left + bounds.width / 2) - pinchOriginX * scale;
                pointY = midpoint.y - (bounds.top + bounds.height / 2) - pinchOriginY * scale;
                updateTransform(); 
            } 
        } else if (isDragging && e.touches.length === 1 && scale > 1) { 
            e.preventDefault(); // ទប់កុំឱ្យទាញប្តូរបទពេលកំពុងពង្រីក
            pointX = e.touches[0].clientX - startX; 
            pointY = e.touches[0].clientY - startY; 
            updateTransform(); 
        }
    }, { passive: false }); 

    container.addEventListener('touchend', (e) => {
        if (e.touches.length < 2) isPinching = false; 
        
        if (e.touches.length === 0) { 
            isDragging = false;
            setImageTransition(true);
            if (scale <= 1) {
                resetZoomState(); 
            } else {
                updateTransform(); // ឱ្យវាលោតចូលគែមវិញយ៉ាងរលូន (Snap to boundary)
            }
        }
        
        // អនុញ្ញាតឱ្យទាញប្តូរបទ (Swipe) តែពេលរូបភាពមានទំហំធម្មតា (Scale = 1) និងមិនមែនកំពុង Zoom
        if (e.changedTouches.length === 1 && scale === 1 && !isPinching) { 
            const diffX = e.changedTouches[0].clientX - startX; 
            if (Math.abs(diffX) > 70) diffX < 0 ? slideFullScreen(1) : slideFullScreen(-1); 
        }

        // ចុច ២ ដង ដើម្បី Zoom (Double Tap)
        const now = new Date().getTime();
        const tapGap = now - lastTapTime;
        if (!gestureWasPinch && e.changedTouches.length === 1 && tapGap < 300 && tapGap > 0) {
            setImageTransition(true);
            if (scale > 1 || currentRotation !== 0) {
                currentRotation = 0;
                appliedImageRotation = null;
                resetZoomState();
            } else {
                scale = 2.5;
                pointX = 0;
                pointY = 0;
                updateTransform();
            }
        }
        if (e.touches.length === 0) {
            lastTapTime = !gestureWasPinch && e.changedTouches.length === 1 ? now : 0;
            gestureWasPinch = false;
        }
    }, { passive: false });

    container.addEventListener('touchcancel', () => {
        isPinching = false;
        isDragging = false;
        gestureWasPinch = false;
        lastTapTime = 0;
        setImageTransition(true);
        updateTransform();
    }, { passive: true });
}

function shareAppDirectly() {
    if (navigator.share) {
        navigator.share({
            title: 'ចម្រៀងសរសើរដំកើងព្រះ',
            text: 'សូមចូលរួមប្រើប្រាស់កម្មវិធីចម្រៀងសរសើរដំកើងព្រះជាមួយយើងខ្ញុំ។',
            url: window.location.href
        }).catch(console.error);
    } else {
        showToast('ការចែករំលែកមិនដំណើរការលើ Browser នេះទេ', 'warning');
    }
}

function toggleFavorite(songId, event) {
    if(event) event.stopPropagation();
    vibratePhone(50);
    if (!playlists['Favorite']) playlists['Favorite'] = [];
    const index = playlists['Favorite'].indexOf(songId);
    if (index === -1) playlists['Favorite'].push(songId); else playlists['Favorite'].splice(index, 1);
    writeStoredJson('user_playlists', playlists);
    syncPlaylistsToCloud();
    updateDesktopSidebarCounts();
    const activeView = document.querySelector('.app-view.active');
    if (activeView && activeView.id === 'viewHome') {
        renderHomeView();
    } else if (activeView && activeView.id === 'viewSongs' && currentFilterType === 'PLAYLIST' && currentFilterValue === 'Favorite') {
        renderSongs();
    } else {
        renderSongsListOnly();
    }
}

function openModal(modalId) { 
    document.getElementById(modalId).classList.add('active'); 
    document.body.classList.add('no-scroll');
}
function closeModal(modalId) { 
    document.getElementById(modalId).classList.remove('active'); 
    document.body.classList.remove('no-scroll');
    if (modalId === 'playlistModal') pendingPlaylistSongId = null;
}

function setPlaylistCreateFieldsVisible(visible) {
    document.getElementById('playlistCreateFields').hidden = !visible;
    const createButton = document.getElementById('showPlaylistCreateFieldsBtn');
    if (createButton) createButton.hidden = visible;
}

function openCreatePlaylistModal() {
    document.getElementById('playlistTargetSongId').value = pendingPlaylistSongId || '';
    document.getElementById('newPlaylistName').value = '';
    document.getElementById('playlistModalTitle').textContent = '📂 បង្កើត Playlist ថ្មី';
    setPlaylistCreateFieldsVisible(true);
    document.getElementById('existingPlaylistsContainer').style.display = 'none';
    document.getElementById('adminSetlistContainer').style.display = 'none';
    openModal('playlistModal');
}

function getSortedSetlistNames(setlists) {
    const khmerDigits = '០១២៣៤៥៦៧៨៩';
    const getWeekNumber = (name) => {
        const match = String(name).match(/[០-៩0-9]+/);
        if (!match) return null;
        const westernDigits = match[0].replace(/[០-៩]/g, digit => String(khmerDigits.indexOf(digit)));
        const number = Number(westernDigits);
        return Number.isFinite(number) ? number : null;
    };

    return Object.keys(setlists || {}).sort((first, second) => {
        const firstNumber = getWeekNumber(first);
        const secondNumber = getWeekNumber(second);
        if (firstNumber === null && secondNumber !== null) return 1;
        if (firstNumber !== null && secondNumber === null) return -1;
        if (firstNumber !== null && secondNumber !== null && firstNumber !== secondNumber) {
            return firstNumber - secondNumber;
        }
        return first.localeCompare(second, 'km');
    });
}

function renderSetlistButtonsInModal(songId) {
    const setlistNames = getSortedSetlistNames(globalSetlists);
    document.getElementById('existingSetlistsList').innerHTML = setlistNames.length
        ? setlistNames.map(week => {
            const exists = (globalSetlists[week] || []).includes(songId);
            const icon = exists ? 'fa-check' : 'fa-plus';
            return `<button type="button" data-setlist-week="${escapeHtml(week)}" onclick="addSongToSetlist(this.dataset.setlistWeek)" style="display:flex; justify-content:space-between; align-items:center; width:100%; border:1px solid var(--primary); border-radius:8px; background:rgba(37,99,235,0.05); color:var(--primary); padding:10px; font-size:0.85rem; font-weight: 600;"><span>📅 ${escapeHtml(week)}</span><i class="fa-solid ${icon}"></i></button>`;
        }).join('')
        : '<div style="font-size:0.85rem; color:var(--text-muted);">មិនទាន់មាន Setlist ទេ</div>';
}

function beginAddSongToPlaylist(songId) {
    if (!songId) {
        showToast('មិនអាចកំណត់បទចម្រៀងសម្រាប់បន្ថែមបានទេ', 'error');
        return;
    }

    pendingPlaylistSongId = songId;
    document.getElementById('playlistTargetSongId').value = songId;
    document.getElementById('newPlaylistName').value = '';
    document.getElementById('playlistModalTitle').textContent = isEditor
        ? '➕ ដាក់ចូល Playlist / Setlist'
        : '➕ ដាក់ចូល Playlist';

    const customKeys = Object.keys(playlists).filter(k => k !== 'Favorite');
    setPlaylistCreateFieldsVisible(customKeys.length === 0);
    const playlistsContainer = document.getElementById('existingPlaylistsContainer');
    const playlistsListEl = document.getElementById('existingPlaylistsList');

    playlistsListEl.innerHTML = customKeys.length
        ? customKeys.map(pName => {
            const exists = (playlists[pName] || []).includes(songId);
            const icon = exists ? 'fa-check' : 'fa-plus';
            return `<button type="button" data-playlist-name="${escapeHtml(pName)}" onclick="addSongToPlaylist(this.dataset.playlistName)" style="display:flex; justify-content:space-between; align-items:center; width:100%; border:1px solid var(--border); border-radius:8px; background:var(--bg); color:var(--text); padding:10px; font-size:0.85rem; font-weight:600;"><span><i class="fa-solid fa-list-ul" style="color:var(--primary); margin-right:6px;"></i>${escapeHtml(pName)}</span><i class="fa-solid ${icon}" style="color:var(--primary);"></i></button>`;
        }).join('')
        : '<div style="font-size:0.85rem; color:var(--text-muted);">មិនទាន់មាន Playlist ផ្ទាល់ខ្លួនទេ — អាចបង្កើតថ្មីខាងលើ</div>';
    playlistsContainer.style.display = 'block';

    const setlistContainer = document.getElementById('adminSetlistContainer');
    if (isEditor) {
        renderSetlistButtonsInModal(songId);
        setlistContainer.style.display = 'block';
    } else {
        setlistContainer.style.display = 'none';
    }

    openModal('playlistModal');
}

function selectPlaylistCard(playlistName) {
    if (pendingPlaylistSongId) {
        addSongToPlaylist(playlistName);
        return;
    }

    filterByPlaylist(playlistName);
}

function openSetlistChooserModal(songId) {
    if (!isEditor) {
        showToast('គណនីនេះមិនមានសិទ្ធិ Editor ទេ', 'error');
        return;
    }

    pendingPlaylistSongId = null;
    document.getElementById('playlistTargetSongId').value = songId;
    setPlaylistCreateFieldsVisible(false);
    document.getElementById('existingPlaylistsContainer').style.display = 'none';
    document.getElementById('playlistModalTitle').textContent = '📅 ដាក់បទទៅ Setlist';

    renderSetlistButtonsInModal(songId);
    document.getElementById('adminSetlistContainer').style.display = 'block';
    openModal('playlistModal');
}

async function addSongToSetlist(weekName) {
    if (!isEditor) {
        showToast('គណនីនេះមិនមានសិទ្ធិ Editor ទេ', 'error');
        return;
    }
    const songId = document.getElementById('playlistTargetSongId').value;
    const list = globalSetlists[weekName] || [];
    if (list.includes(songId)) {
        showToast(`បទនេះមានក្នុង ${weekName} រួចហើយ`, 'warning');
        closeModal('playlistModal');
        return;
    }
    const updatedSetlists = { ...globalSetlists, [weekName]: [...list, songId] };
    try {
        await db.collection("public_settings").doc("setlists").set(updatedSetlists, { merge: true });
        globalSetlists = updatedSetlists;
        showToast(`បានបញ្ចូលទៅ ${weekName} ជោគជ័យ`, 'success', 'create');
    } catch (error) {
        console.error('Unable to add song to setlist:', error);
        showToast(`មិនអាចបញ្ចូលបានទេ៖ ${error.message}`, 'error');
    }
    closeModal('playlistModal');
}

function addSongToPlaylist(playlistName) {
    const songId = pendingPlaylistSongId || document.getElementById('playlistTargetSongId').value;
    if (!songId || !playlists[playlistName]) {
        showToast('មិនអាចបន្ថែមបទទៅ Playlist នេះបានទេ', 'error');
        return;
    }

    if (playlists[playlistName].includes(songId)) {
        showToast('បទនេះមានក្នុង Playlist រួចហើយ', 'info');
    } else {
        playlists[playlistName].push(songId);
        if (!writeStoredJson('user_playlists', playlists)) {
            playlists[playlistName].pop();
            pendingPlaylistSongId = null;
            closeModal('playlistModal');
            renderPlaylistsView();
            return;
        }
        syncPlaylistsToCloud();
        showToast('បានបញ្ចូលទៅ Playlist ជោគជ័យ', 'success', 'create');
    }
    pendingPlaylistSongId = null;
    document.getElementById('playlistTargetSongId').value = '';
    closeModal('playlistModal');
    renderPlaylistsView();
}

function saveNewPlaylist() {
    const input = document.getElementById('newPlaylistName');
    const songId = pendingPlaylistSongId || document.getElementById('playlistTargetSongId').value;
    const name = input.value.trim();
    if (!name) {
        showToast('សូមបញ្ចូលឈ្មោះ Playlist ជាមុនសិន', 'warning');
        return;
    }
    if (name === 'Favorite') {
        showToast('ឈ្មោះ Favorite សម្រាប់ប៊ូតុងបេះដូងប៉ុណ្ណោះ', 'warning');
        return;
    }
    if (playlists[name]) {
        showToast('មាន Playlist ឈ្មោះនេះរួចហើយ', 'warning');
        return;
    }

    playlists[name] = songId ? [songId] : [];
    if (!writeStoredJson('user_playlists', playlists)) {
        delete playlists[name];
        return;
    }
    syncPlaylistsToCloud();
    input.value = '';
    pendingPlaylistSongId = null;
    document.getElementById('playlistTargetSongId').value = '';
    closeModal('playlistModal');
    renderPlaylistsView();
    showToast('បង្កើត Playlist ថ្មីជោគជ័យ', 'success', 'create');
}

function deletePlaylist(event, pName) { 
    event.stopPropagation(); 
    showCustomConfirm(
        'លុប Playlist', 
        `តើអ្នកពិតជាចង់លុប Playlist "${pName}" មែនទេ? ទិន្នន័យនេះមិនអាចទាញមកវិញបានទេ។`, 
        async () => {
            const deletedPlaylist = playlists[pName];
            delete playlists[pName]; 
            if (!writeStoredJson('user_playlists', playlists)) {
                playlists[pName] = deletedPlaylist;
                renderPlaylistsView();
                return;
            }
            renderPlaylistsView();
            showToast('លុប Playlist រួចរាល់', 'success', 'delete');

            const shouldSyncCloud = Boolean(currentUser);
            const synced = await syncPlaylistsToCloud();
            if (shouldSyncCloud && !synced) {
                showToast('បានលុបនៅលើឧបករណ៍ ប៉ុន្តែមិនអាចរក្សាទុកការលុបទៅ Cloud បានទេ', 'warning');
            }
        }
    );
}

window.addEventListener('online', () => updateOnlineStatus()); 
window.addEventListener('offline', () => updateOnlineStatus());

function updateOnlineStatus() {
    applyChristmasSeasonalTheme();

    const badge = document.getElementById('offlineSyncBadge');
    const dot = document.getElementById('statusDot'); 
    const text = document.getElementById('statusText');
    const detail = document.getElementById('statusDetail');
    const retryBtn = document.getElementById('offlineRetryBtn');
    if (!badge || !dot || !text || !detail || !retryBtn) return;
    
    const lastSyncTimestamp = Number(localStorage.getItem('songs_last_synced_at'));
    const lastSyncText = Number.isFinite(lastSyncTimestamp) && lastSyncTimestamp > 0
        ? new Intl.DateTimeFormat(document.documentElement.lang === 'en' ? 'en' : 'km-KH', {
            hour: 'numeric',
            minute: '2-digit'
        }).format(new Date(lastSyncTimestamp))
        : 'មិនទាន់បានធ្វើបច្ចុប្បន្នភាព';

    const serverReachable = navigator.onLine && firestoreReachable !== false;
    if (serverReachable) { 
        dot.className = 'status-dot status-online'; 
        text.innerText = 'អនឡាញ'; 
        detail.innerText = `ធ្វើបច្ចុប្បន្នភាពចុងក្រោយ ${lastSyncText}`;
        retryBtn.hidden = true;
        badge.classList.remove('offline');
    } else { 
        dot.className = 'status-dot status-offline'; 
        text.innerText = navigator.onLine ? 'មិនអាចភ្ជាប់ទៅកាន់ Server' : 'បាត់ការតភ្ជាប់ (Offline)'; 
        detail.innerText = `ប្រើទិន្នន័យរក្សាទុក · ចុងក្រោយ ${lastSyncText}`;
        retryBtn.hidden = false;
        badge.classList.add('offline');
    }

    badge.classList.add('show');
    if (serverReachable) {
        setTimeout(() => badge.classList.remove('show'), 3000);
    }
}

async function retryConnection() {
    const retryBtn = document.getElementById('offlineRetryBtn');
    if (retryBtn) retryBtn.disabled = true;
    showToast('កំពុងពិនិត្យការតភ្ជាប់ទៅកាន់ Server...', 'info');

    try {
        const loaded = await fetchAllSongsSilently('server');
        if (!loaded) {
            showToast('មិនអាចភ្ជាប់ទៅកាន់ Server បានទេ សូមសាកម្ដងទៀត', 'warning');
            return;
        }
        showToast('បានភ្ជាប់ម្តងទៀត', 'success');
        updateOnlineStatus();
    } catch (error) {
        console.warn('Connection retry failed:', error);
        showToast('មិនអាចភ្ជាប់ទៅកាន់ Server បានទេ សូមសាកម្ដងទៀត', 'warning');
    } finally {
        if (retryBtn) retryBtn.disabled = false;
    }
}

function handleGoogleLogin() { const provider = new firebase.auth.GoogleAuthProvider(); auth.signInWithPopup(provider); }
function handleLogout() { auth.signOut(); showToast('បានចាកចេញ', 'info'); }

function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function safeHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) return '';
    try {
        const url = new URL(value.trim(), window.location.href);
        return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
    } catch (error) {
        return '';
    }
}

function safeImageUrl(value) {
    if (typeof value !== 'string') return '';
    const imageUrl = value.trim();
    if (/^data:image\/(?:jpeg|png|gif|webp);base64,/i.test(imageUrl)) return imageUrl;
    return safeHttpUrl(imageUrl);
}

function openSongMedia(button) {
    const url = button && button.dataset ? safeHttpUrl(button.dataset.mediaUrl) : '';
    if (!url) {
        showToast('តំណចម្រៀងមិនត្រឹមត្រូវ', 'warning');
        return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
}






function transposeSingleChord(chord, steps) {
    if (!chord || steps === 0) return chord;
    
    let parts = chord.split('/');
    
    let transposedParts = parts.map(part => {
        let rootMatch = part.match(/^[A-G][#b]?/);
        if (!rootMatch) return part; 
        
        let root = rootMatch[0];
        let suffix = part.substring(root.length); 
        
        let index = keysSharp.indexOf(root);
        if (index === -1) index = keysFlat.indexOf(root);
        if (index === -1) return part; 
        
        let newIndex = (index + steps) % 12;
        if (newIndex < 0) newIndex += 12;
        
        return keysSharp[newIndex] + suffix;
    });

    return transposedParts.join('/');
}

function changeTranspose(step) {
    currentTransposeStep += step;
    
    let currentIndex = keysSharp.indexOf(baseSongKey);
    if (currentIndex === -1) currentIndex = keysFlat.indexOf(baseSongKey);
    
    if (currentIndex !== -1) {
        let newIndex = (currentIndex + currentTransposeStep) % 12;
        if (newIndex < 0) newIndex += 12;
        
        let newKey = keysSharp[newIndex]; 
        document.getElementById('transposeLabel').innerText = newKey; 
        updateCapoSuggestion(newKey); 
    } else {
        document.getElementById('transposeLabel').innerText = currentTransposeStep > 0 ? `+${currentTransposeStep}` : currentTransposeStep;
        updateCapoSuggestion(""); 
    }
    
    const song = currentFilteredSongs[currentFullscreenIndex];
    if (song && song.lyrics) {
        renderLyricsToHTML(song.lyrics);
    }
}

function updateCapoSuggestion(currentKey) {
    const capoEl = document.getElementById('capoSuggestion');
    if (!capoEl) return;
    
    if (!currentKey) {
        capoEl.style.display = 'none';
        return;
    }

    const suggestions = {
        "C#": "Capo 1 ➔ C",
        "Db": "Capo 1 ➔ C",
        "D#": "Capo 1 ➔ D  |  Capo 3 ➔ C",
        "Eb": "Capo 1 ➔ D  |  Capo 3 ➔ C",
        "F":  "Capo 1 ➔ E  |  Capo 5 ➔ C",
        "F#": "Capo 2 ➔ E  |  Capo 4 ➔ D",
        "Gb": "Capo 2 ➔ E  |  Capo 4 ➔ D",
        "G#": "Capo 1 ➔ G  |  Capo 4 ➔ E",
        "Ab": "Capo 1 ➔ G  |  Capo 4 ➔ E",
        "A#": "Capo 1 ➔ A  |  Capo 3 ➔ G",
        "Bb": "Capo 1 ➔ A  |  Capo 3 ➔ G",
        "B":  "Capo 2 ➔ A  |  Capo 4 ➔ G"
    };

    if (suggestions[currentKey]) {
        capoEl.innerHTML = `💡 ${suggestions[currentKey]}`;
        capoEl.style.display = 'block';
    } else {
        capoEl.style.display = 'none'; 
    }
}

function renderLyricsToHTML(rawText) {
    if(!rawText) return;
    const container = document.getElementById('fullScreenLyrics');
    const lines = rawText.split('\n');
    let html = '';

    const renderChordWord = (chordText, lyricText) => {
        const leadingWhitespace = lyricText.match(/^\s*/)[0];
        const anchoredLyrics = lyricText.slice(leadingWhitespace.length) || '\u00A0\u00A0';
        const leadingHtml = leadingWhitespace
            ? `<span class="lyric">${escapeHtml(leadingWhitespace)}</span>`
            : '';
        const chord = transposeSingleChord(chordText, currentTransposeStep);
        return `${leadingHtml}<span class="chord-word"><span class="chord">${escapeHtml(chord)}</span><span class="lyric">${escapeHtml(anchoredLyrics)}</span></span>`;
    };

    lines.forEach(line => {
        if (line.trim() === '') {
            html += '<br>'; return;
        }
        
        if (/^(Intro|I\.|II\.|III\.|IV\.|Pre|R1\.|R2\.|Chorus|Bridge|Instr\.)/i.test(line)) {
            let lineHtml = `<div class="lyric-line" style="font-weight: 800; color: var(--primary); margin-top: 15px;">`;
            const parts = line.split(/\[(.*?)\]/g);
            if (parts.length === 1 && !line.includes('[')) {
                lineHtml += escapeHtml(line);
            } else {
                for(let i=0; i<parts.length; i++) {
                    if(i % 2 === 0) {
                        if(parts[i]) lineHtml += `<span class="lyric">${escapeHtml(parts[i])}</span>`;
                    } else {
                        let nextText = parts[i+1] || '\u00A0\u00A0';
                        lineHtml += renderChordWord(parts[i], nextText);
                        i++;
                    }
                }
            }
            lineHtml += `</div>`;
            html += lineHtml;
            return;
        }

        let lineHtml = '<div class="lyric-line">';
        const parts = line.split(/\[(.*?)\]/g);

        if (parts.length === 1 && !line.includes('[')) { 
            lineHtml += `<span class="lyric">${escapeHtml(line)}</span>`;
        } else {
            for(let i=0; i<parts.length; i++) {
                if(i % 2 === 0) { 
                    if(parts[i]) {
                        lineHtml += `<span class="lyric">${escapeHtml(parts[i])}</span>`;
                    }
                } else { 
                    let nextText = parts[i+1] || '\u00A0\u00A0'; 
                    lineHtml += renderChordWord(parts[i], nextText);
                    i++; 
                }
            }
        }
        lineHtml += '</div>';
        html += lineHtml;
    });

    container.innerHTML = html;
}

function updateFullScreenContent() {
    const song = currentFilteredSongs[currentFullscreenIndex]; if (!song) return;
    if (typeof livePlaylistViewerActive !== 'undefined' && livePlaylistViewerActive) {
        renderLivePlaylistFullscreenContent(song);
        return;
    }
    const modal = document.getElementById('fullScreenModal');
    
    document.getElementById('fullScreenTitle').innerText = song.title || 'រូបភាព';
    document.getElementById('pageCounter').innerText = `${currentFullscreenIndex + 1} / ${currentFilteredSongs.length}`;
    
    const imgEl = document.getElementById('fullScreenImg');
    const lyricsEl = document.getElementById('fullScreenLyrics');
    const transposeEl = document.getElementById('transposeControls');

    currentTransposeStep = 0; 
    
    let rawKey = song.songKey || "C";
    baseSongKey = rawKey.split(/[\s,/-]+/)[0].trim();
    if (!baseSongKey) baseSongKey = "C";
    document.getElementById('transposeLabel').innerText = baseSongKey;
    updateCapoSuggestion(baseSongKey);

    if (song.lyrics && song.lyrics.length > 5) {
        modal.classList.add('lyrics-mode');
        imgEl.style.display = 'none';
        lyricsEl.style.display = 'block';
        
        // ធានាថាផ្ទាំង Transpose ត្រូវតែជា flex តែលាក់សិន (រង់ចាំចុច)
        transposeEl.style.display = 'flex'; 
        transposeEl.classList.remove('show-tools'); 
        
        // បង្ហាញប៊ូតុង Tools នៅក្នុងរបារខាងក្រោម
        const toolsBtn = document.getElementById('toolbarToolsBtn');
        if (toolsBtn) toolsBtn.style.display = 'flex';
        
        renderLyricsToHTML(song.lyrics);
    } else {
        // ... (កូដសម្រាប់ពេលមានតែរូបភាព គឺទុកនៅដដែល)
        modal.classList.remove('lyrics-mode');
        imgEl.style.display = 'block';
        imgEl.src = safeImageUrl(song.imageUrl) || 'https://via.placeholder.com/300x400?text=No+Image'; 
        lyricsEl.style.display = 'none';
        transposeEl.style.display = 'none';
        
        // លាក់ប៊ូតុង Tools បើចម្រៀងមានតែរូបភាព
        const toolsBtn = document.getElementById('toolbarToolsBtn');
        if (toolsBtn) toolsBtn.style.display = 'none';
    }
    currentRotation = 0; // <--- បន្ថែមបន្ទាត់នេះនៅទីនេះ
    resetZoomState();
}

async function removeSongFromSetlist(songId, event) {
    if(event) event.stopPropagation();
    if (currentFilterType === 'SETLIST' && currentFilterValue && isEditor) {
        const week = currentFilterValue;
        if (confirm(`តើអ្នកពិតជាចង់ដកបទនេះចេញពី Setlist "${week}" មែនទេ?`)) {
            const list = globalSetlists[week] || [];
            const index = list.indexOf(songId);
            if (index !== -1) {
                const updatedSetlists = {
                    ...globalSetlists,
                    [week]: list.filter((id) => id !== songId)
                };
                try {
                    await db.collection("public_settings").doc("setlists").set(updatedSetlists, { merge: true });
                    globalSetlists = updatedSetlists;
                    showToast('បានដកចេញពី Setlist រួចរាល់', 'success', 'delete');
                    renderSongs();
                } catch (error) {
                    console.error('Unable to remove song from setlist:', error);
                    showToast(`ដកបទចេញពី Setlist មិនបាន៖ ${error.message}`, 'error');
                }
            }
        }
    }
}

function renderSongsListOnly(isAppending = false, startIndex = 0) {
    const grid = document.getElementById('songGrid');
    if (!grid) return;
    grid.setAttribute('aria-busy', 'false');

    if (songsLoadError && songsList.length === 0) {
        renderSongsLoadError(grid);
        return;
    }
    if (!isDataLoaded) {
        grid.setAttribute('aria-busy', 'true');
        grid.setAttribute('aria-label', 'កំពុងទាញយកបទចម្រៀង');
        grid.innerHTML = getSkeletonHTML(8);
        return;
    }
    grid.setAttribute('aria-busy', 'false');
    grid.removeAttribute('aria-label');
    if (currentFilteredSongs.length === 0) {
        const searchInput = document.getElementById('searchInput');
        const hasSearch = searchInput && searchInput.value.trim().length > 0;
        const hasFilter = currentFilterType !== 'ALL';
        const actionHtml = (hasSearch || hasFilter)
            ? `<button type="button" class="empty-action-button" onclick="resetFilters()"><i class="fa-solid fa-arrow-rotate-right" aria-hidden="true"></i> បង្ហាញបទទាំងអស់</button>`
            : '';
        grid.innerHTML = `<div class="empty-state">
            <i class="fa-solid fa-magnifying-glass empty-icon"></i>
            <div class="empty-title">រកមិនឃើញចម្រៀងឡើយ</div>
            <div class="empty-desc">សូមសាកល្បងស្វែងរកដោយប្រើពាក្យផ្សេង ឬពិនិត្យអក្ខរាវិរុទ្ធឡើងវិញ។</div>
            ${actionHtml}
        </div>`; return;
    }

    const isCustomPlaylist = currentFilterType === 'PLAYLIST' && currentFilterValue !== 'Favorite';
    const isSetlistAdmin = currentFilterType === 'SETLIST' && isEditor;
    
    // កំណត់ថាត្រូវយកទិន្នន័យពីណាដល់ណា
    let itemsToDisplay = [];
    if (isAppending) {
        itemsToDisplay = currentFilteredSongs.slice(startIndex, displayedItemCount);
    } else {
        itemsToDisplay = currentFilteredSongs.slice(0, displayedItemCount);
    }

    let html = itemsToDisplay.map((song) => {
        const inFav = (playlists['Favorite'] || []).includes(song.id);
        const keyHtml = song.songKey ? `<span class="song-key-badge">${escapeHtml(song.songKey)}</span>` : '';
        const mediaUrl = safeHttpUrl(song.mediaUrl);
        const playBtnHtml = mediaUrl ? `<button class="card-play-btn" onclick="playFloatingAudio('${escapeHtml(song.id)}', event)"><i class="fa-solid fa-play" style="margin-left:3px;"></i></button>` : '';
        
        let cardThumbnail = `<div class="song-text-preview" onclick="openFullScreenModal('${escapeHtml(song.id)}')">${getCardThumbnailHTML(song, false)}</div>`;
        const imageUrl = safeImageUrl(song.imageUrl);
        if (imageUrl) {
             cardThumbnail = `<img src="${escapeHtml(imageUrl)}" class="song-img" alt="${escapeHtml(song.title)}" loading="lazy" onclick="openFullScreenModal('${escapeHtml(song.id)}')">`;
        }

        return `
            <div class="song-card" id="song-card-${escapeHtml(song.id)}" ${(isCustomPlaylist || isSetlistAdmin) ? `draggable="true" ondragstart="handleDragStart(event, '${escapeHtml(song.id)}')" ondragover="handleDragOver(event)" ondrop="handleDrop(event, '${escapeHtml(song.id)}')" ondragend="handleDragEnd(event)"` : ''}>
                <div class="song-img-container${imageUrl ? ' has-song-image' : ''}">
                    <button class="fav-img-btn ${inFav ? 'active' : ''}" onclick="toggleFavorite('${escapeHtml(song.id)}', event)"><i class="${inFav ? 'fa-solid' : 'fa-regular'} fa-heart"></i></button>
                    ${playBtnHtml}
                    ${cardThumbnail}
                </div>
                <div class="song-info">
                    <div class="song-title-row">
                        <span class="song-title selectable-text" title="${escapeHtml(song.title)}">${escapeHtml(song.title)}</span>
                        <button class="btn-more-options" onclick="toggleSongMenu(event, '${escapeHtml(song.id)}')"><i class="fa-solid fa-ellipsis-vertical"></i></button>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px;">
                        <div class="song-artist selectable-text">🎤 ${escapeHtml(song.artist || 'មិនស្គាល់')} ${keyHtml}</div>
                        <button class="btn-add-playlist-title" onclick="beginAddSongToPlaylist('${escapeHtml(song.id)}')"><i class="fa-solid fa-plus"></i> Playlist</button>
                    </div>
                    <div class="card-dropdown" id="dropdown-${song.id}">
                        ${mediaUrl ? `<button class="card-dropdown-item" data-media-url="${escapeHtml(mediaUrl)}" onclick="openSongMedia(this)"><i class="fa-solid fa-play"></i> ស្តាប់ភ្លេង</button>` : ''}
                        <button class="card-dropdown-item" onclick="shareSongImage('${escapeHtml(song.id)}')"><i class="fa-solid fa-share-nodes"></i> Share ចម្រៀង</button>
                        <button class="card-dropdown-item" onclick="downloadSongAction('${escapeHtml(song.id)}')"><i class="fa-solid fa-download"></i> Save ទុក</button>
                        ${isEditor ? `<button class="card-dropdown-item editor-only" onclick="openSetlistChooserModal('${escapeHtml(song.id)}')"><i class="fa-solid fa-calendar-plus"></i> ដាក់ចូល Setlist</button>` : ''}
                        ${(isCustomPlaylist) ? `<button class="card-dropdown-item danger" onclick="removeSongFromPlaylist('${escapeHtml(song.id)}', event)"><i class="fa-solid fa-minus"></i> ដកចេញពី Playlist</button>` : ''}
                        ${(isSetlistAdmin) ? `<button class="card-dropdown-item danger" onclick="removeSongFromSetlist('${escapeHtml(song.id)}', event)"><i class="fa-solid fa-minus"></i> ដកចេញពី Setlist</button>` : ''}
                        <button class="card-dropdown-item editor-only" onclick="openEditSongModal('${escapeHtml(song.id)}')"><i class="fa-solid fa-pen"></i> កែប្រែ (Edit)</button>
                        <button class="card-dropdown-item danger editor-only" onclick="deleteSong('${escapeHtml(song.id)}')"><i class="fa-solid fa-trash"></i> លុបចោល</button>
                    </div>
                </div>
            </div>`;
    }).join('');

    if (isAppending) {
        // លុបកូដ Loading ចាស់ចេញ រួចវាយបញ្ចួលតែថ្មីចូលខាងក្រោម (មិនប៉ះពាល់កាតចាស់)
        const spinner = document.getElementById('loadingSpinner');
        if (spinner) spinner.remove();
        const oldSentinel = document.getElementById('scrollSentinel');
        if (oldSentinel) oldSentinel.remove();
        
        grid.insertAdjacentHTML('beforeend', html);
        
        if (displayedItemCount < currentFilteredSongs.length) { 
            grid.insertAdjacentHTML('beforeend', `<div id="scrollSentinel" style="height: 1px; width: 100%; grid-column: 1 / -1;"></div>`); 
        }
        observeSentinel();
    } else {
        if (displayedItemCount < currentFilteredSongs.length) { 
            html += `<div id="scrollSentinel" style="height: 1px; width: 100%; grid-column: 1 / -1;"></div>`; 
        }
        grid.innerHTML = html; 
        observeSentinel();
    }
}


function removeSongFromPlaylist(songId, event) {
    if(event) event.stopPropagation();
    
    if (currentFilterType === 'PLAYLIST' && currentFilterValue) {
        const pName = currentFilterValue;
        if (confirm(`តើអ្នកពិតជាចង់ដកបទនេះចេញពី Playlist "${pName}" មែនទេ?`)) {
            const index = playlists[pName].indexOf(songId);
            if (index !== -1) {
                playlists[pName].splice(index, 1);
                writeStoredJson('user_playlists', playlists);
                syncPlaylistsToCloud(); 
                renderSongs(); 
                showToast('បានដកចេញពី Playlist រួចរាល់', 'success', 'delete');
            }
        }
    }
}

let baseLyricFontSize = 1.05;
function changeFontSize(step) {
    baseLyricFontSize += step;
    if (baseLyricFontSize < 0.5) baseLyricFontSize = 0.5;
    if (baseLyricFontSize > 3.0) baseLyricFontSize = 3.0;
    
    document.querySelectorAll('.lyric').forEach(el => {
        el.style.fontSize = baseLyricFontSize + 'rem';
    });
    document.querySelectorAll('.chord-word').forEach(el => {
        el.style.fontSize = baseLyricFontSize + 'rem';
    });
    document.querySelectorAll('.chord').forEach(el => {
        el.style.fontSize = (baseLyricFontSize * 0.85) + 'rem'; 
    });
}

let isPresentationMode = false;
function togglePresentationMode() {
    const modal = document.getElementById('fullScreenModal');
    isPresentationMode = !isPresentationMode;
    if (isPresentationMode) {
        modal.classList.add('presentation-mode');
        showToast('បានបើក Presentation Mode', 'info');
    } else {
        modal.classList.remove('presentation-mode');
        showToast('បានបិទ Presentation Mode', 'info');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const lyricsContainer = document.getElementById('fullScreenLyrics');
    let touchstartX = 0;
    let touchendX = 0;
    
    lyricsContainer.addEventListener('touchstart', e => {
        touchstartX = e.changedTouches[0].screenX;
    }, { passive: true });
    
    lyricsContainer.addEventListener('touchend', e => {
        touchendX = e.changedTouches[0].screenX;
        handleLyricsSwipe();
    }, { passive: true });
    
    function handleLyricsSwipe() {
        const swipeDist = touchendX - touchstartX;
        if (Math.abs(swipeDist) > 70) { 
            if (swipeDist < 0) slideFullScreen(1); 
            else slideFullScreen(-1); 
        }
    }
});


const originalCloseFullScreen = closeFullScreenModalDirect;
window.closeFullScreenModalDirect = function() {
    if (isMetronomePlaying) toggleMetronomePlay(); 
    document.getElementById('metronomePanel').style.display = 'none'; 
    originalCloseFullScreen();
}

const basicChords = {
    "C": [-1, 3, 2, 0, 1, 0], "Cm": [-1, 3, 5, 5, 4, 3], "C#": [-1, 4, 6, 6, 6, 4],
    "D": [-1, -1, 0, 2, 3, 2], "Dm": [-1, -1, 0, 2, 3, 1], "D#": [-1, 6, 8, 8, 8, 6],
    "E": [0, 2, 2, 1, 0, 0], "Em": [0, 2, 2, 0, 0, 0], "Eb": [-1, 6, 8, 8, 8, 6],
    "F": [1, 3, 3, 2, 1, 1], "Fm": [1, 3, 3, 1, 1, 1], "F#": [2, 4, 4, 3, 2, 2],
    "G": [3, 2, 0, 0, 0, 3], "Gm": [3, 5, 5, 3, 3, 3], "G#": [4, 6, 6, 5, 4, 4],
    "A": [-1, 0, 2, 2, 2, 0], "Am": [-1, 0, 2, 2, 1, 0], "Bb": [-1, 1, 3, 3, 3, 1],
    "B": [-1, 2, 4, 4, 4, 2], "Bm": [-1, 2, 4, 4, 3, 2]
};

document.addEventListener('click', function(e) {
    if(e.target.classList.contains('chord')) {
        let chordName = e.target.innerText.trim();
        showChordModal(chordName);
    }
            const homeSearchBox = document.querySelector('.home-search-bar-modern');
        const homeDropdown = document.getElementById('homeSearchDropdown');
        if (homeSearchBox && homeDropdown && !homeSearchBox.contains(e.target)) {
            homeDropdown.style.display = 'none';
        }

});

function closeChordModal() {
    document.getElementById('chordModal').classList.remove('active');
}

function showChordModal(chordName) {
    document.getElementById('chordModalTitle').innerText = chordName;
    document.getElementById('chordModal').classList.add('active');
    document.body.classList.add('no-scroll');
    drawChordDiagram(chordName);
}

function getBestChordMatch(chordName) {
    if (typeof fullChordLibrary !== 'undefined' && fullChordLibrary[chordName]) return fullChordLibrary[chordName];
    if (typeof basicChords !== 'undefined' && basicChords[chordName]) return basicChords[chordName];

    let noSlash = chordName.split('/')[0];
    if (typeof fullChordLibrary !== 'undefined' && fullChordLibrary[noSlash]) return fullChordLibrary[noSlash];
    if (typeof basicChords !== 'undefined' && basicChords[noSlash]) return basicChords[noSlash];

    let rootOnly = noSlash.replace(/add9|maj9|maj11|m11|dim7|dim|aug|sus2/g, '');
    if (typeof fullChordLibrary !== 'undefined' && fullChordLibrary[rootOnly]) return fullChordLibrary[rootOnly];
    if (typeof basicChords !== 'undefined' && basicChords[rootOnly]) return basicChords[rootOnly];
    
    let basicMatch = noSlash.match(/^[A-G][#b]?m?/);
    if (basicMatch) {
        let finalChord = basicMatch[0];
        if (typeof fullChordLibrary !== 'undefined' && fullChordLibrary[finalChord]) return fullChordLibrary[finalChord];
        if (typeof basicChords !== 'undefined' && basicChords[finalChord]) return basicChords[finalChord];
    }

    return null; 
}

function drawChordDiagram(chordName) {
    const canvas = document.getElementById('chordCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    let positions = getBestChordMatch(chordName);
    
    if (!positions) {
        ctx.fillStyle = "#64748b";
        ctx.font = "14px 'Kantumruy Pro', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("មិនមានទិន្នន័យ", canvas.width/2, canvas.height/2);
        return;
    }

    const startX = 25; const startY = 40; const stringSpacing = 20; const fretSpacing = 30;

    const stringsName = ['E', 'A', 'D', 'G', 'B', 'e'];
    ctx.font = "12px Arial"; ctx.fillStyle = "#94a3b8"; ctx.textAlign = "center";
    for(let i=0; i<6; i++) {
        ctx.fillText(stringsName[i], startX + i * stringSpacing, startY - 20);
    }

    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) { 
        ctx.beginPath();
        ctx.moveTo(startX + i * stringSpacing, startY);
        ctx.lineTo(startX + i * stringSpacing, startY + 4 * fretSpacing);
        ctx.stroke();
    }
    
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(startX + 5 * stringSpacing, startY);
    ctx.stroke();

    ctx.lineWidth = 1.5;
    for (let i = 1; i <= 4; i++) { 
        ctx.beginPath();
        ctx.moveTo(startX, startY + i * fretSpacing);
        ctx.lineTo(startX + 5 * stringSpacing, startY + i * fretSpacing);
        ctx.stroke();
    }

    for (let i = 0; i < 6; i++) {
        let fret = positions[i];
        let x = startX + i * stringSpacing;
        
        if (fret === -1) {
            ctx.fillStyle = "#ef4444"; ctx.font = "14px Arial";
            ctx.fillText("X", x, startY - 5);
        } else if (fret === 0) {
            ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(x, startY - 8, 4, 0, Math.PI*2); ctx.stroke();
        } else {
            let y = startY + (fret - 0.5) * fretSpacing; 
            let displayFret = fret;
            if(Math.max(...positions) > 4) {
                let minFret = Math.min(...positions.filter(p => p > 0));
                displayFret = fret - minFret + 1;
                y = startY + (displayFret - 0.5) * fretSpacing;
                
                if(i === 0 || (i > 0 && positions[i-1] <= 0)) {
                    ctx.fillStyle = "#3b82f6"; ctx.font = "bold 12px Arial";
                    ctx.fillText(minFret + "fr", startX - 15, startY + 0.5 * fretSpacing);
                }
            }
            
            ctx.fillStyle = "#2563eb";
            ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI*2); ctx.fill();
        }
    }
}










const fullChordLibrary = {
    "C": [-1, 3, 2, 0, 1, 0], "Cm": [-1, 3, 5, 5, 4, 3], "C7": [-1, 3, 2, 3, 1, 0], "Cm7": [-1, 3, 5, 3, 4, 3], "Cmaj7": [-1, 3, 2, 0, 0, 0], "Csus4": [-1, 3, 3, 0, 1, 0],
    "C#": [-1, 4, 6, 6, 6, 4], "C#m": [-1, 4, 6, 6, 5, 4], "C#7": [-1, 4, 6, 4, 6, 4], "C#m7": [-1, 4, 6, 4, 5, 4], "C#maj7": [-1, 4, 6, 5, 6, 4], "C#sus4": [-1, 4, 6, 6, 7, 4],
    "D": [-1, -1, 0, 2, 3, 2], "Dm": [-1, -1, 0, 2, 3, 1], "D7": [-1, -1, 0, 2, 1, 2], "Dm7": [-1, -1, 0, 2, 1, 1], "Dmaj7": [-1, -1, 0, 2, 2, 2], "Dsus4": [-1, -1, 0, 2, 3, 3],
    "Eb": [-1, 6, 8, 8, 8, 6], "Ebm": [-1, 6, 8, 8, 7, 6], "Eb7": [-1, 6, 8, 6, 8, 6], "Ebm7": [-1, 6, 8, 6, 7, 6], "Ebmaj7": [-1, 6, 8, 7, 8, 6], "Ebsus4": [-1, 6, 8, 8, 9, 6],
    "E": [0, 2, 2, 1, 0, 0], "Em": [0, 2, 2, 0, 0, 0], "E7": [0, 2, 0, 1, 0, 0], "Em7": [0, 2, 0, 0, 0, 0], "Emaj7": [0, 2, 1, 1, 0, 0], "Esus4": [0, 2, 2, 2, 0, 0],
    "F": [1, 3, 3, 2, 1, 1], "Fm": [1, 3, 3, 1, 1, 1], "F7": [1, 3, 1, 2, 1, 1], "Fm7": [1, 3, 1, 1, 1, 1], "Fmaj7": [-1, -1, 3, 2, 1, 0], "Fsus4": [1, 3, 3, 3, 1, 1],
    "F#": [2, 4, 4, 3, 2, 2], "F#m": [2, 4, 4, 2, 2, 2], "F#7": [2, 4, 2, 3, 2, 2], "F#m7": [2, 4, 2, 2, 2, 2], "F#maj7": [-1, -1, 4, 3, 2, 1], "F#sus4": [2, 4, 4, 4, 2, 2],
    "G": [3, 2, 0, 0, 0, 3], "Gm": [3, 5, 5, 3, 3, 3], "G7": [3, 2, 0, 0, 0, 1], "Gm7": [3, 5, 3, 3, 3, 3], "Gmaj7": [3, 2, 0, 0, 0, 2], "Gsus4": [3, 3, 0, 0, 1, 3],
    "G#": [4, 6, 6, 5, 4, 4], "G#m": [4, 6, 6, 4, 4, 4], "G#7": [4, 6, 4, 5, 4, 4], "G#m7": [4, 6, 4, 4, 4, 4], "G#maj7": [4, 6, 5, 5, 4, 4], "G#sus4": [4, 6, 6, 6, 4, 4],
    "A": [-1, 0, 2, 2, 2, 0], "Am": [-1, 0, 2, 2, 1, 0], "A7": [-1, 0, 2, 0, 2, 0], "Am7": [-1, 0, 2, 0, 1, 0], "Amaj7": [-1, 0, 2, 1, 2, 0], "Asus4": [-1, 0, 2, 2, 3, 0],
    "Bb": [-1, 1, 3, 3, 3, 1], "Bbm": [-1, 1, 3, 3, 2, 1], "Bb7": [-1, 1, 3, 1, 3, 1], "Bbm7": [-1, 1, 3, 1, 2, 1], "Bbmaj7": [-1, 1, 3, 2, 3, 1], "Bbsus4": [-1, 1, 3, 3, 4, 1],
    "B": [-1, 2, 4, 4, 4, 2], "Bm": [-1, 2, 4, 4, 3, 2], "B7": [-1, 2, 1, 2, 0, 2], "Bm7": [-1, 2, 4, 2, 3, 2], "Bmaj7": [-1, 2, 4, 3, 4, 2], "Bsus4": [-1, 2, 4, 4, 5, 2]
};

function switchTunerTab(tabName) {
    const tunerBtn = document.getElementById('tabBtnTuner');
    const libBtn = document.getElementById('tabBtnLibrary');
    const tunerContent = document.getElementById('tunerTabContent');
    const libContent = document.getElementById('libraryTabContent');

    if (tabName === 'tuner') {
        tunerBtn.classList.add('active');
        libBtn.classList.remove('active');
        tunerContent.style.display = 'flex';
        libContent.style.display = 'none';
    } else {
        libBtn.classList.add('active');
        tunerBtn.classList.remove('active');
        tunerContent.style.display = 'none';
        libContent.style.display = 'flex';
        
        if (isTunerActive) toggleTunerAction();
        
        updateLibraryChord();
    }
}

function updateLibraryChord() {
    const root = document.getElementById('chordRootSelect').value;
    const type = document.getElementById('chordTypeSelect').value;
    const chordName = root + type;
    
    document.getElementById('libraryChordNameDisplay').innerText = chordName;
    drawCustomChordDiagram(chordName, 'libraryChordCanvas');
}

function drawCustomChordDiagram(chordName, canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    let positions = fullChordLibrary[chordName];
    
    if (!positions) {
        ctx.fillStyle = "#64748b";
        ctx.font = "14px 'Kantumruy Pro', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("មិនមានទិន្នន័យ", canvas.width/2, canvas.height/2);
        return;
    }

    const startX = 30; const startY = 40; const stringSpacing = 20; const fretSpacing = 30;

    const stringsName = ['E', 'A', 'D', 'G', 'B', 'e'];
    ctx.font = "13px Arial"; ctx.fillStyle = "#94a3b8"; ctx.textAlign = "center";
    for(let i=0; i<6; i++) {
        ctx.fillText(stringsName[i], startX + i * stringSpacing, startY - 20);
    }

    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) { 
        ctx.beginPath(); ctx.moveTo(startX + i * stringSpacing, startY); ctx.lineTo(startX + i * stringSpacing, startY + 4 * fretSpacing); ctx.stroke();
    }
    
    ctx.lineWidth = 4; 
    ctx.beginPath(); ctx.moveTo(startX, startY); ctx.lineTo(startX + 5 * stringSpacing, startY); ctx.stroke();

    ctx.lineWidth = 1.5;
    for (let i = 1; i <= 4; i++) { 
        ctx.beginPath(); ctx.moveTo(startX, startY + i * fretSpacing); ctx.lineTo(startX + 5 * stringSpacing, startY + i * fretSpacing); ctx.stroke();
    }

    for (let i = 0; i < 6; i++) {
        let fret = positions[i];
        let x = startX + i * stringSpacing;
        
        if (fret === -1) {
            ctx.fillStyle = "#ef4444"; ctx.font = "bold 15px Arial"; ctx.fillText("X", x, startY - 5);
        } else if (fret === 0) {
            ctx.strokeStyle = "#10b981"; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(x, startY - 8, 4.5, 0, Math.PI*2); ctx.stroke();
        } else {
            let displayFret = fret;
            let y = startY + (displayFret - 0.5) * fretSpacing;
            
            if(Math.max(...positions) > 4) {
                let minFret = Math.min(...positions.filter(p => p > 0));
                displayFret = fret - minFret + 1;
                y = startY + (displayFret - 0.5) * fretSpacing;
                
                if(i === 0 || (i > 0 && positions[i-1] <= 0)) {
                    ctx.fillStyle = "#3b82f6"; ctx.font = "bold 13px Arial";
                    ctx.fillText(minFret + "fr", startX - 20, startY + 0.5 * fretSpacing);
                }
            }
            
            ctx.fillStyle = "#2563eb";
            ctx.beginPath(); ctx.arc(x, y, 7.5, 0, Math.PI*2); ctx.fill();
        }
    }
}

function toggleProfilePopup(event) {
    if(event) event.stopPropagation();
    const popup = document.getElementById('profilePopup');
    const profileBtn = document.getElementById('homeProfileBtn');
    
    if(popup) {
        popup.classList.toggle('show');
        
        if(popup.classList.contains('show')) {
            if(profileBtn) profileBtn.classList.add('active'); 
            renderProfilePopup();
        } else {
            if(profileBtn) profileBtn.classList.remove('active'); 
        }
    }
}

function renderProfilePopup() {
    const content = document.getElementById('profilePopupContent');
    if (!content) return;

    if (currentUser) {
        let roleHtml = isAdmin ? '👑 Admin' : (isEditor ? '✏️ Editor' : '👤 សមាជិក');
        content.innerHTML = `
            <div class="profile-popup-header">
                <img src="${escapeHtml(safeImageUrl(currentUser.photoURL) || 'https://via.placeholder.com/100')}" class="profile-popup-avatar" alt="User">
                <div style="overflow: hidden;">
                    <div class="profile-popup-name">${escapeHtml(currentUser.displayName || 'អ្នកប្រើប្រាស់')}</div>
                    <div class="profile-popup-email">${escapeHtml(currentUser.email || '')}</div>
                    <div class="profile-popup-role">${roleHtml}</div>
                </div>
            </div>
            <button class="profile-popup-btn" onclick="switchTab('settings'); toggleProfilePopup();"><i class="fa-solid fa-gear"></i> ចូលទៅការកំណត់ (Settings)</button>
            <div style="height: 8px;"></div>
            <button class="profile-popup-btn danger" onclick="handleLogout(); toggleProfilePopup();"><i class="fa-solid fa-right-from-bracket"></i> ចាកចេញ (Logout)</button>
        `;
    } else {
        content.innerHTML = `
            <div style="text-align: center; padding: 10px 0 15px 0;">
                <i class="fa-regular fa-circle-user" style="font-size: 3.5rem; color: var(--text-muted); margin-bottom: 10px;"></i>
                <div style="font-size: 0.85rem; color: var(--text-muted); font-weight: 600;">អ្នកមិនទាន់បាន Login នៅឡើយទេ</div>
            </div>
            <button class="profile-popup-btn" style="background: var(--primary); color: white;" onclick="handleGoogleLogin(); toggleProfilePopup();"><i class="fa-brands fa-google"></i> Login ចូលប្រើប្រាស់</button>
        `;
    }
}


const worshipVerses = [
    { text: "«គួរឱ្យជីវិតទាំងឡាយដែលមានដង្ហើម បានសរសើរដល់ព្រះយ៉េហូវ៉ាចុះ។»", ref: "ទំនុកតម្កើង ១៥០:៦" },
    { text: "«មកចុះ យើងនឹងច្រៀងថ្វាយព្រះយេហូវ៉ា ចូរយើងឡើងសំឡេងដោយអំណរដល់ថ្មដានៃសេចក្ដីសង្គ្រោះរបស់យើង»", ref: "ទំនុកតម្កើង ៩៥:១" },
    { text: "«ចូរគោរពប្រតិបត្តិដល់ព្រះយេហូវ៉ា ដោយអរសប្បាយឲ្យចូលមកនៅចំពោះទ្រង់ ដោយច្រៀងចំរៀងចុះ»", ref: "ទំនុកតម្កើង ១០០:២" },
    { text: "«ចូរច្រៀងបទថ្មីថ្វាយព្រះយេហូវ៉ាចូរឲ្យជនទាំងឡាយ នៅផែនដីច្រៀងថ្វាយព្រះយេហូវ៉ាចុះ»", ref: "ទំនុកតម្កើង ៩៦:១" },
    { text: "«ចូរឲ្យព្រះបន្ទូលនៃព្រះគ្រីស្ទ បានសណ្ឋិតនៅក្នុងអ្នករាល់គ្នាជាបរិបូរ ដោយប្រាជ្ញាគ្រប់យ៉ាង ទាំងបង្រៀន ហើយទូន្មានគ្នា ដោយនូវទំនុកដំកើង ទំនុកបរិសុទ្ធ នឹងចំរៀងខាងឯវិញ្ញាណ ទាំងច្រៀងក្នុងចិត្តថ្វាយព្រះ ដោយព្រះគុណ»", ref: "កូលុស ៣:១៦" },
    { text: "«ឱព្រះអម្ចាស់ ជាព្រះនៃទូលបង្គំអើយ ទូលបង្គំនឹងសរសើរទ្រង់ឲ្យអស់ពីចិត្ត ហើយនឹងលើកដំកើងព្រះនាមទ្រង់ជាដរាបតទៅ»", ref: "ទំនុកតម្កើង ៨៦:១២" },
    { text: "«ខ្ញុំនឹងលើកសរសើរដល់ព្រះយេហូវ៉ាគ្រប់ ពេលវេលាសេចក្ដីសរសើរពីទ្រង់ នឹងនៅក្នុងមាត់ខ្ញុំជានិច្ច»", ref: "ទំនុកតម្កើង ៣៤:១" },
    { text: "«សូមអនុញ្ញាតឲ្យបបូរមាត់ទូលបង្គំ បានពោលពាក្យសរសើរ ដ្បិតទ្រង់បង្រៀនអស់ទាំងបញ្ញត្តរបស់ទ្រង់ដល់ទូលបង្គំ»", ref: "ទំនុកតម្កើង ១១៩:១៧១" }
];

function displayRandomVerse() {
    const verseTextEl = document.getElementById('dailyVerseText');
    const verseRefEl = document.getElementById('dailyVerseRef');
    
    if (verseTextEl && verseRefEl) {
        const randomIndex = Math.floor(Math.random() * worshipVerses.length);
        const verse = worshipVerses[randomIndex];
        verseTextEl.innerText = verse.text;
        verseRefEl.innerText = verse.ref;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    displayRandomVerse();
});

let isChordsHidden = localStorage.getItem('setting_hide_chords') === 'true';

function toggleChordsVisibility() {
    isChordsHidden = !isChordsHidden;
    localStorage.setItem('setting_hide_chords', isChordsHidden ? 'true' : 'false');
    applyChordsVisibility();
    vibratePhone(30); 
}

function applyChordsVisibility() {
    const lyricsContainer = document.getElementById('fullScreenLyrics');
    const toggleBtn = document.getElementById('toggleChordsBtn');
    const toggleIcon = document.getElementById('toggleChordsIcon');
    const toggleText = document.getElementById('toggleChordsText');
    
    if (!lyricsContainer || !toggleBtn) return;

    if (isChordsHidden) {
        lyricsContainer.classList.add('lyrics-chords-hidden');
        toggleBtn.style.color = 'var(--danger)';
        toggleIcon.className = 'fa-solid fa-e';
        toggleText.innerText = 'បើក';
    } else {
        lyricsContainer.classList.remove('lyrics-chords-hidden');
        toggleBtn.style.color = 'var(--text)';
        toggleIcon.className = 'fa-solid fa-eye-slash';
        toggleText.innerText = 'បិទ';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    applyChordsVisibility();
});

function playStringTone(noteName, frequency, btnElement) {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    osc.type = 'triangle'; 
    osc.frequency.value = frequency;

    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    gainNode.gain.setValueAtTime(0.5, audioCtx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 1.5);

    osc.start();
    osc.stop(audioCtx.currentTime + 1.5);

    document.querySelectorAll('.string-btn').forEach(b => b.classList.remove('active'));
    if (btnElement) btnElement.classList.add('active');
    setTimeout(() => {
        if (btnElement) btnElement.classList.remove('active');
    }, 400);

    showToast(`កំពុងចាក់សំឡេងខ្សែ: ${noteName}`, 'info');
}

// =========================================
// បិទបើកកន្លែង Search នៅទំព័រចម្រៀង (YouTube Style)
// =========================================
function toggleSongsSearchMode(isActive) {
    const normalHeader = document.getElementById('songsNormalHeader');
    const searchHeader = document.getElementById('songsSearchHeader');
    const searchInput = document.getElementById('searchInput');

    if (isActive) {
        normalHeader.style.display = 'none';
        searchHeader.style.display = 'flex';
        setTimeout(() => searchInput.focus(), 100);
    } else {
        normalHeader.style.display = 'flex';
        searchHeader.style.display = 'none';
        clearSearchInput();
    }
}

// =========================================
// មុខងារ Search ដោយឡែកសម្រាប់ Home Page
// =========================================
document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        return;
    }

    if (e.code === 'Space') {
        e.preventDefault(); 
        toggleApplePlayPause();
    }

    if (e.code === 'ArrowRight') {
        playNextSong();
    }

    if (e.code === 'ArrowLeft') {
        playPrevSong();
    }

    if (e.code === 'Escape') {
        const fullScreenModal = document.getElementById('fullScreenModal');
        const appleFullPlayer = document.getElementById('appleFullPlayer');
        
        if (fullScreenModal && fullScreenModal.classList.contains('active')) {
            closeFullScreenModalDirect();
        } else if (appleFullPlayer && appleFullPlayer.classList.contains('active')) {
            closeAppleFullScreenPlayer();
        } else {
            document.querySelectorAll('.modal.active').forEach(modal => {
                modal.classList.remove('active');
                document.body.classList.remove('no-scroll');
            });
        }
    }
});

// =========================================
// មុខងារ Swipe អូសឆ្វេង/ស្តាំ ដើម្បីប្តូរ Tab លើទូរស័ព្ទ
// =========================================
document.addEventListener('DOMContentLoaded', () => {
    const mainContent = document.querySelector('.main-content');
    if (!mainContent) return;

    let touchStartX = 0;
    let touchStartY = 0;
    let touchEndX = 0;
    let touchEndY = 0;

    const tabOrder = ['home', 'songs', 'albums', 'settings'];

    mainContent.addEventListener('touchstart', e => {
        touchStartX = e.changedTouches[0].screenX;
        touchStartY = e.changedTouches[0].screenY;
    }, { passive: true });

    mainContent.addEventListener('touchend', e => {
        touchEndX = e.changedTouches[0].screenX;
        touchEndY = e.changedTouches[0].screenY;
        handleSwipeGesture(e.target);
    }, { passive: true });

    function handleSwipeGesture(target) {
        if (document.getElementById('fullScreenModal')?.classList.contains('active') ||
            target.closest('.horizontal-scroll-modern') || 
            target.closest('.filter-chips') || 
            target.closest('input') || 
            target.closest('textarea')) {
            return;
        }

        const diffX = touchEndX - touchStartX;
        const diffY = touchEndY - touchStartY;

        if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 80) {
            const currentActiveView = document.querySelector('.app-view.active');
            if (!currentActiveView) return;

            const currentTabId = currentActiveView.id.replace('view', '').toLowerCase();
            const currentIndex = tabOrder.indexOf(currentTabId);

            if (currentIndex === -1) return;

            if (diffX < 0) {
                if (currentIndex < tabOrder.length - 1) {
                    switchTab(tabOrder[currentIndex + 1]);
                }
            } else {
                if (currentIndex > 0) {
                    switchTab(tabOrder[currentIndex - 1]);
                }
            }
        }
    }
});

// =========================================
// មុខងារអូសចុះក្រោមដើម្បីបិទ (Swipe Down to Dismiss)
// =========================================
document.addEventListener('DOMContentLoaded', () => {
    const fullScreenModal = document.getElementById('fullScreenModal');
    const lyricsContainer = document.getElementById('fullScreenLyrics');
    
    let startY = 0;
    let startX = 0;
    let isDraggingDown = false;
    let isDetermined = false;
    
    fullScreenModal.addEventListener('touchstart', (e) => {
        if ((typeof scale !== 'undefined' && scale > 1) || e.touches.length > 1) {
            isDraggingDown = false;
            isDetermined = false;
            return;
        }
        
        if (fullScreenModal.classList.contains('lyrics-mode') && lyricsContainer.scrollTop > 5) {
            return;
        }
        
        startX = e.touches[0].screenX;
        startY = e.touches[0].screenY;
        isDraggingDown = false;
        isDetermined = false;
        
        fullScreenModal.style.transition = 'none';
    }, { passive: true });
    
    fullScreenModal.addEventListener('touchmove', (e) => {
        if (e.touches.length !== 1 || isPinching || (typeof scale !== 'undefined' && scale > 1)) {
            isDraggingDown = false;
            isDetermined = false;
            fullScreenModal.style.transform = '';
            return;
        }

        if (typeof isAutoScrolling !== 'undefined' && isAutoScrolling) return; 

        const currentY = e.touches[0].screenY;
        const currentX = e.touches[0].screenX;
        const diffY = currentY - startY;
        const diffX = currentX - startX;
        
        if (!isDetermined) {
            if (Math.abs(diffY) > Math.abs(diffX) && diffY > 10) {
                isDraggingDown = true;
            }
            if (Math.abs(diffY) > 10 || Math.abs(diffX) > 10) {
                isDetermined = true;
            }
        }
        
        if (isDraggingDown && diffY > 0) {
            fullScreenModal.style.transform = `translateY(${diffY}px)`;
            if (e.cancelable) e.preventDefault(); 
        }
    }, { passive: false });
    
    fullScreenModal.addEventListener('touchend', (e) => {
        if (!isDraggingDown) return;
        isDraggingDown = false;
        isDetermined = false;
        
        const diffY = e.changedTouches[0].screenY - startY;
        fullScreenModal.style.transition = 'transform 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
        
        if (diffY > 120) {
            closeFullScreenModalDirect();
            setTimeout(() => { 
                fullScreenModal.style.transform = ''; 
            }, 300);
        } else {
            fullScreenModal.style.transform = '';
        }
    }, { passive: true });
});

// ====================================================
// មុខងារ AUTO-SCROLL (បញ្ចូលក្នុងផ្ទាំង Key រួចរាល់)
// ====================================================

let currentScrollSpeed = 1.0;
let isAutoScrollExpanded = false;

function toggleExpandOrPlay(e) {
    if(e) e.stopPropagation();
    const panel = document.getElementById('autoScrollSpeedPanel');
    if (!panel) return;
    panel.style.display = 'flex';
    isAutoScrollExpanded = true;
}

function collapsePanel() {
    const panel = document.getElementById('autoScrollSpeedPanel');
    if (panel) panel.style.display = 'none';
    isAutoScrollExpanded = false;
}

function executePlayPause() {
    const mainBtn = document.getElementById('scrollTogglePlayBtn');
    const lyricsContainer = document.getElementById('fullScreenLyrics');

    if (autoScrollFrameReq) {
        stopAutoScroll();
        if (mainBtn) mainBtn.classList.remove('playing');
        const toggleButton = document.getElementById('autoScrollToggleBtn');
        if (toggleButton) toggleButton.classList.remove('active');
        showToast("បានផ្អាក Auto-Scroll", "info");
    } else {
        if (!lyricsContainer) return;

        function scrollStep() {
            lyricsContainer.scrollTop += currentScrollSpeed;
            if (lyricsContainer.scrollTop + lyricsContainer.clientHeight >= lyricsContainer.scrollHeight - 2) {
                stopAutoScroll();
                if (mainBtn) mainBtn.classList.remove('playing');
            } else {
                autoScrollFrameReq = requestAnimationFrame(scrollStep);
            }
        }

        autoScrollFrameReq = requestAnimationFrame(scrollStep);
        if (mainBtn) mainBtn.classList.add('playing');
        const toggleButton = document.getElementById('autoScrollToggleBtn');
        if (toggleButton) toggleButton.classList.add('active');
        showToast("កំពុងរំកិលស្វ័យប្រវត្តិ...", "success");
    }
}

function stopAutoScroll() {
    if (autoScrollFrameReq) {
        cancelAnimationFrame(autoScrollFrameReq);
        autoScrollFrameReq = null;
    }
    const toggleButton = document.getElementById('autoScrollToggleBtn');
    if (toggleButton) toggleButton.classList.remove('active');
}

function adjustScrollSpeed(delta, e) {
    if(e) e.stopPropagation();
    currentScrollSpeed = Math.round((currentScrollSpeed + delta) * 10) / 10;
    if (currentScrollSpeed < 0.4) currentScrollSpeed = 0.4;
    if (currentScrollSpeed > 3.0) currentScrollSpeed = 3.0;

    const label = document.getElementById('scrollSpeedText');
    if (label) label.innerText = currentScrollSpeed.toFixed(1) + 'x';
}

function checkAndDisplayAutoScrollBar() {
    stopAutoScroll();
    collapsePanel();
    const mainBtn = document.getElementById('scrollTogglePlayBtn');
    if (mainBtn) mainBtn.classList.remove('playing');
    const toggleButton = document.getElementById('autoScrollToggleBtn');
    const modal = document.getElementById('fullScreenModal');
    if (toggleButton) toggleButton.style.display = modal && modal.classList.contains('lyrics-mode') ? 'flex' : 'none';
}

const nativeUpdateFullScreen = updateFullScreenContent;
updateFullScreenContent = function() {
    nativeUpdateFullScreen();
    checkAndDisplayAutoScrollBar();
};

const nativeCloseFS = closeFullScreenModalDirect;
closeFullScreenModalDirect = function() {
    stopAutoScroll();
    collapsePanel();
    nativeCloseFS();
};

// បើអ្នកប្រើប្រាស់ចុចកន្លែងផ្សេងលើអេក្រង់ ឲ្យវាលាក់ផ្ទាំងនេះទៅវិញដោយស្វ័យប្រវត្តិ
document.addEventListener('click', (e) => {
    const panel = document.getElementById('transposeControls');
    const btn = document.getElementById('toolbarToolsBtn'); // ប្តូរ ID ត្រង់នេះ
    if (panel && panel.classList.contains('show-tools') && !panel.contains(e.target) && btn && !btn.contains(e.target)) {
        panel.classList.remove('show-tools');
    }
});
// ទប់ស្កាត់ការចុច Back Button លើទូរស័ព្ទ កុំឲ្យចេញពីកម្មវិធី
window.addEventListener('popstate', function(event) {
    // ១. បិទផ្ទាំងអត្ថបទ (Full Screen) បើវាកំពុងបើក
    const fsModal = document.getElementById('fullScreenModal');
    if (fsModal && fsModal.classList.contains('active')) closeFullScreenModalDirect();
    
    // ២. បិទផ្ទាំងចាក់ភ្លេង (Apple Player) បើវាកំពុងបើក
    const applePlayer = document.getElementById('appleFullPlayer');
    if (applePlayer && applePlayer.classList.contains('active')) closeAppleFullScreenPlayer();
    
    // ៣. បិទ Modal តូចៗផ្សេងៗ
    document.querySelectorAll('.modal.active').forEach(modal => {
        modal.classList.remove('active');
        document.body.classList.remove('no-scroll');
    });
});
// បញ្ឈប់ Auto-scroll ពេលអ្នកប្រើប្រាស់ប៉ះអូសអត្ថបទ
document.addEventListener('DOMContentLoaded', () => {
    const lyricsContainer = document.getElementById('fullScreenLyrics');
    if (lyricsContainer) {
        lyricsContainer.addEventListener('touchstart', () => {
            // បើ Auto-scroll កំពុងដើរ យើងបញ្ជាឲ្យវាឈប់
            if (typeof autoScrollFrameReq !== 'undefined' && autoScrollFrameReq) {
                executePlayPause(); 
                showToast("បានផ្អាកការអូសស្វ័យប្រវត្តិ", "info");
            }
        }, { passive: true });
        
        // សម្រាប់ពេលអូស Mouse (Scroll) លើកុំព្យូទ័រ
        lyricsContainer.addEventListener('wheel', () => {
            if (typeof autoScrollFrameReq !== 'undefined' && autoScrollFrameReq) {
                executePlayPause(); 
            }
        }, { passive: true });
    }
});
function toggleMusicTools(e) {
    if(e) e.stopPropagation();
    const panel = document.getElementById('transposeControls');
    if (!panel) return;
    
    if (panel.classList.contains('show-tools')) {
        panel.classList.remove('show-tools');
        // ទុកពេលឱ្យ CSS Animation ដើរចប់សិន សឹមបិទ display
        setTimeout(() => {
            if (!panel.classList.contains('show-tools')) {
                panel.style.display = 'none';
            }
        }, 300);
    } else {
        panel.style.display = 'flex';
        // ប្រើ requestAnimationFrame ដើម្បីធានាថាធាតុបង្ហាញចេញសិន ទើបបន្ថែម Class ស្លាយ
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                panel.classList.add('show-tools');
            });
        });
    }
}

// លាក់ផ្ទាំងនេះទៅវិញដោយស្វ័យប្រវត្តិ ពេលចុចកន្លែងផ្សេងលើអេក្រង់
document.addEventListener('click', (e) => {
    const panel = document.getElementById('transposeControls');
    const btn = document.getElementById('toolbarToolsBtn');
    if (panel && panel.classList.contains('show-tools')) {
        // បើកន្លែងដែលចុច មិនមែនជាផ្ទាំង panel ហើយក៏មិនមែនជាប៊ូតុង Tools នោះលាក់វាវិញ
        if (!panel.contains(e.target) && btn && !btn.contains(e.target)) {
            panel.classList.remove('show-tools');
        }
    }
});
// មុខងារចុច Share និង Save ពីផ្ទាំង Full Screen
function handleFullScreenAction(action) {
    const song = currentFilteredSongs[currentFullscreenIndex];
    if (!song) return;

    if (action === 'share') {
        shareSongImage(song.id); // ហៅមុខងារ Share 
    } else if (action === 'save') {
        downloadSongAction(song.id); // ហៅមុខងារ ទាញយក
    }
}
// មុខងារហៅ Custom Confirm Box
function showCustomConfirm(title, message, onConfirmCallback) {
    document.getElementById('confirmDialogTitle').innerText = title;
    document.getElementById('confirmDialogMessage').innerText = message;
    
    openModal('customConfirmModal');
    
    const btnOk = document.getElementById('btnConfirmOk');
    const btnCancel = document.getElementById('btnConfirmCancel');
    
    // បង្កើត Clone ដើម្បីលុប Event Listener ចាស់ៗចោល (ការពារការចុចម្តង លុប២ដង)
    const newBtnOk = btnOk.cloneNode(true);
    const newBtnCancel = btnCancel.cloneNode(true);
    btnOk.parentNode.replaceChild(newBtnOk, btnOk);
    btnCancel.parentNode.replaceChild(newBtnCancel, btnCancel);
    
    // ចុចយល់ព្រម
    newBtnOk.addEventListener('click', () => {
        closeModal('customConfirmModal');
        if (onConfirmCallback) onConfirmCallback();
    });
    
    // ចុចបោះបង់
    newBtnCancel.addEventListener('click', () => {
        closeModal('customConfirmModal');
    });
}