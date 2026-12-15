// =========================================
// Apple Music Style Player Logic (ជាមួយ YouTube API)
// =========================================
let currentPlayQueue = [];
let currentQueueIndex = -1;
let currentAudioType = 'html5'; 
let sleepTimerTimeout = null;
let sleepTimerMinutes = 0;
let repeatMode = 'off';
let playbackSpeed = Number(localStorage.getItem('player_playback_speed')) || 1;
let keepScreenAwakeEnabled = localStorage.getItem('keep_screen_awake') !== 'false';

let ytPlayer;
let isYoutubeReady = false;
let ytProgressTimer;
let pendingYoutubeVideoId = null;

// ... កូដ document.addEventListener('DOMContentLoaded' ... សម្រាប់ ytplayer
document.addEventListener('DOMContentLoaded', () => {
    if (!document.getElementById('ytplayer')) {
        const ytDiv = document.createElement('div');
        ytDiv.id = 'ytplayer';
        ytDiv.style.cssText = 'position: fixed; bottom: 0; right: 0; width: 300px; height: 300px; z-index: -9999; opacity: 0.01; pointer-events: none;';
        document.body.appendChild(ytDiv);
    }
    const tag = document.createElement('script');
    tag.src = "https://www.youtube.com/iframe_api";
    const firstScriptTag = document.getElementsByTagName('script')[0];
    firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
});
// ... កូដ window.onYouTubeIframeAPIReady ...

window.onYouTubeIframeAPIReady = function() {
    ytPlayer = new YT.Player('ytplayer', {
        height: '300',
        width: '300',
        videoId: '',
        playerVars: {
            'autoplay': 1, 
            'playsinline': 1,
            'controls': 0,
            'disablekb': 1,
            'fs': 0,
            'rel': 0,
            'showinfo': 0,
            'iv_load_policy': 3,
            'origin': window.location.origin
        },
        events: {
            'onReady': () => {
                isYoutubeReady = true;
                applyPlaybackSpeed();
                if (pendingYoutubeVideoId) {
                    const videoId = pendingYoutubeVideoId;
                    pendingYoutubeVideoId = null;
                    ytPlayer.loadVideoById(videoId);
                    ytPlayer.playVideo();
                }
            },
            'onStateChange': onPlayerStateChange,
            'onError': (e) => { 
                console.error("YouTube Error: ", e.data); 
                const durationDisplay = document.getElementById('durationDisplay');
                if (durationDisplay) durationDisplay.innerText = "មិនអាចចាក់បាន";
                pendingYoutubeVideoId = null;
                stopYtProgress();
                updatePlayButtons('<i class="fa-solid fa-play"></i>');
                showToast('វីដេអូនេះមិនអនុញ្ញាតឲ្យចាក់ក្រៅ YouTube ទេ', 'error');
            }
        }
    });
};
// ... កូដ function onPlayerStateChange ...
function onPlayerStateChange(event) {
    if (currentAudioType !== 'youtube') return;

    if (event.data == YT.PlayerState.ENDED) {
        handlePlaybackEnded();
    } else if (event.data == YT.PlayerState.PLAYING) {
        startYtProgress();
        updatePlayButtons('<i class="fa-solid fa-pause"></i>');
        recordCurrentSongInRecentHistory();
    } else if (event.data == YT.PlayerState.PAUSED) {
        stopYtProgress();
        updatePlayButtons('<i class="fa-solid fa-play"></i>');
    } else if (event.data == YT.PlayerState.BUFFERING) {
        const durationDisplay = document.getElementById('durationDisplay');
        if (durationDisplay) durationDisplay.innerText = "កំពុងផ្ទុក...";
    }
}
// ... កូដ function extractYouTubeID ...
function extractYouTubeID(url) {
    let videoID = '';
    const regExp = /^.*((youtu.be\/)|(v\/)|(\/u\/\w\/)|(embed\/)|(watch\?))\??v?=?([^#&?]*).*/;
    const match = url.match(regExp);
    if (match && match[7].length == 11) {
        videoID = match[7];
    }
    return videoID;
}

function handleAudioPlaybackFailure(error) {
    if (error && error.name === 'AbortError') return;
    console.error("Audio Playback Error:", error);
    updatePlayButtons('<i class="fa-solid fa-play"></i>');
    showToast('មិនអាចចាក់ឯកសារសំឡេងនេះបានទេ សូមសាកល្បងម្ដងទៀត', 'warning');
}

function playHtmlAudio(audio, songId) {
    if (songId) audio.dataset.pendingHistorySongId = songId;
    else delete audio.dataset.pendingHistorySongId;
    audio.play().catch(error => {
        if (audio.dataset.pendingHistorySongId === songId) delete audio.dataset.pendingHistorySongId;
        handleAudioPlaybackFailure(error);
    });
}

function recordCurrentSongInRecentHistory(songId) {
    const song = songId
        ? currentPlayQueue.find(item => item.id === songId)
        : currentPlayQueue[currentQueueIndex];
    if (song && typeof recordSongInRecentHistory === 'function') {
        recordSongInRecentHistory(song.id);
    }
}

// ... កូដ function playFloatingAudio ...
function playFloatingAudio(songId, event, preserveQueue = false) {
    if (event) event.stopPropagation();
    
    if (!preserveQueue) {
        const filteredQueueHasSong = currentFilteredSongs.some(song => song.id === songId);
        currentPlayQueue = [...(filteredQueueHasSong ? currentFilteredSongs : songsList)];
        currentQueueIndex = currentPlayQueue.findIndex(s => s.id === songId);
    } else {
        currentQueueIndex = currentPlayQueue.findIndex(s => s.id === songId);
    }
    
    if (currentQueueIndex === -1) return;
    const song = currentPlayQueue[currentQueueIndex];
    updateUpNextCount();
    const upNextOverlay = document.getElementById('upNextOverlay');
    if (upNextOverlay && upNextOverlay.classList.contains('active')) renderUpNextQueue();
    if (!song.mediaUrl) {
        showToast('បទចម្រៀងនេះមិនទាន់មានតំណសំឡេងទេ', 'warning');
        return;
    }

    const audio = document.getElementById('audioElement');
    const ytId = extractYouTubeID(song.mediaUrl);
    
    const miniTitle = document.getElementById('miniPlayerTitle');
    if (miniTitle) miniTitle.innerText = song.title || 'Unknown';
    const miniCover = document.getElementById('miniPlayerCover');
    if (miniCover) miniCover.src = (song.imageUrl && song.imageUrl.length > 10) ? song.imageUrl : 'https://via.placeholder.com/150/2563eb/ffffff?text=Worship';
    
    const fullTitle = document.getElementById('fullPlayerTitle');
    if (fullTitle) fullTitle.innerText = song.title || 'Unknown';
    const fullArtist = document.getElementById('fullPlayerArtist');
    if (fullArtist) fullArtist.innerText = song.artist || 'Unknown Artist';
    const fullCover = document.getElementById('fullPlayerCover');
    if (fullCover) fullCover.src = (song.imageUrl && song.imageUrl.length > 10) ? song.imageUrl : 'https://via.placeholder.com/600/2563eb/ffffff?text=Worship';

    const miniPlayer = document.getElementById('appleMiniPlayer');
    if (miniPlayer) miniPlayer.classList.add('active');
    
    // បន្ថែមកូដនេះថ្មី សម្រាប់បញ្ជាពី Lock Screen
    if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
            title: song.title || 'Unknown',
            artist: song.artist || 'Unknown Artist',
            album: song.album || 'ចម្រៀងសរសើរដំកើងព្រះ',
            artwork: [
                { src: (song.imageUrl && song.imageUrl.length > 10) ? song.imageUrl : 'https://via.placeholder.com/512/2563eb/ffffff?text=Worship', sizes: '512x512', type: 'image/jpeg' }
            ]
        });
        navigator.mediaSession.setActionHandler('play', () => toggleApplePlayPause());
        navigator.mediaSession.setActionHandler('pause', () => toggleApplePlayPause());
        navigator.mediaSession.setActionHandler('previoustrack', () => playPrevSong());
        navigator.mediaSession.setActionHandler('nexttrack', () => playNextSong());
    }
    // បញ្ចប់កូដថែមថ្មី
    
    
    if (ytId) {
        currentAudioType = 'youtube';
        showToast('កំពុងចាក់ពី YouTube (មិនអាចបិទអេក្រង់បានទេ)', 'info');
        if (audio) {
            delete audio.dataset.pendingHistorySongId;
            audio.pause();
        }
        
        updateProgressBarUI(0, 0);
        updatePlayButtons('<i class="fa-solid fa-pause"></i>');
        
        if (isYoutubeReady && ytPlayer && ytPlayer.loadVideoById) {
            ytPlayer.loadVideoById(ytId);
            ytPlayer.playVideo(); 
        } else {
            updatePlayButtons('<i class="fa-solid fa-play"></i>');
            pendingYoutubeVideoId = ytId;
            showToast('កំពុងតភ្ជាប់ទៅ YouTube សូមរង់ចាំ...', 'info');
        }
    } else {
        currentAudioType = 'html5';
        pendingYoutubeVideoId = null;
        if (isYoutubeReady && ytPlayer && ytPlayer.pauseVideo) ytPlayer.pauseVideo(); 
        
        if(audio) {
            audio.src = song.mediaUrl;
            applyPlaybackSpeed();
            playHtmlAudio(audio, song.id);
        }
    }
    syncScreenWakeLock(htmlContent.includes('fa-pause'));
}

async function syncScreenWakeLock(isPlaying) {
    if (isPlaying && keepScreenAwakeEnabled) {
        await requestWakeLock();
    } else {
        releaseWakeLock();
    }
}

function updateKeepScreenAwakeUI() {
    const button = document.getElementById('keepScreenAwakeButton');
    if (!button) return;
    button.classList.toggle('active', keepScreenAwakeEnabled);
    button.setAttribute('aria-pressed', keepScreenAwakeEnabled ? 'true' : 'false');
    button.setAttribute('aria-label', keepScreenAwakeEnabled ? 'បិទការរក្សាអេក្រង់បើក' : 'បើកការរក្សាអេក្រង់');
    button.title = keepScreenAwakeEnabled ? 'រក្សាអេក្រង់បើក' : 'អេក្រង់អាចផ្អាក';
    const label = button.querySelector('span');
    if (label) label.textContent = keepScreenAwakeEnabled ? 'រក្សាអេក្រង់បើក' : 'អេក្រង់អាចផ្អាក';
}

function toggleKeepScreenAwake(event) {
    if (event) event.stopPropagation();
    keepScreenAwakeEnabled = !keepScreenAwakeEnabled;
    localStorage.setItem('keep_screen_awake', keepScreenAwakeEnabled ? 'true' : 'false');
    updateKeepScreenAwakeUI();

    const fullPlayer = document.getElementById('appleFullPlayer');
    syncScreenWakeLock(Boolean(fullPlayer && fullPlayer.classList.contains('is-playing')));
}
// ... កូដ function toggleApplePlayPause ...
function toggleApplePlayPause(event) {
    if (event) event.stopPropagation();
    else if (window.event) window.event.stopPropagation();
    
    if (currentAudioType === 'youtube') {
        if (isYoutubeReady && ytPlayer && ytPlayer.getPlayerState) {
            const state = ytPlayer.getPlayerState();
            if (state === YT.PlayerState.PLAYING) ytPlayer.pauseVideo();
            else ytPlayer.playVideo();
        }
    } else {
        const audio = document.getElementById('audioElement');
        if (!audio || !audio.src) return;
        if (audio.paused) {
            const song = currentPlayQueue[currentQueueIndex];
            playHtmlAudio(audio, song ? song.id : null);
        } else {
            audio.pause();
            updatePlayButtons('<i class="fa-solid fa-play"></i>');
        }
    }
}

function updatePlayButtons(htmlContent) {
    const miniBtn = document.getElementById('miniPlayPauseBtn');
    const fullBtn = document.getElementById('fullPlayPauseBtn');
    if (miniBtn) miniBtn.innerHTML = htmlContent;
    if (fullBtn) fullBtn.innerHTML = htmlContent;
    
    const fullPlayer = document.getElementById('appleFullPlayer');
    if (fullPlayer) {
        if (htmlContent.includes('fa-pause')) {
            fullPlayer.classList.add('is-playing');
            // ប្រាប់ Lock Screen ថាកំពុងលេង
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'; 
        } else {
            fullPlayer.classList.remove('is-playing');
            // ប្រាប់ Lock Screen ថាបាន Pause
            if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
        }
    }
}

function playNextSong(event) {
    if (event) event.stopPropagation();
    else if (window.event) window.event.stopPropagation();
    
    if (repeatMode === 'all' && currentQueueIndex === currentPlayQueue.length - 1) {
        playQueueIndex(0);
    } else if (currentQueueIndex >= 0 && currentQueueIndex < currentPlayQueue.length - 1) {
        playQueueIndex(currentQueueIndex + 1);
    }
}

function handlePlaybackEnded() {
    if (repeatMode === 'one') {
        if (currentAudioType === 'youtube' && isYoutubeReady && ytPlayer.seekTo) {
            ytPlayer.seekTo(0, true);
            ytPlayer.playVideo();
        } else {
            const audio = document.getElementById('audioElement');
            if (audio) {
                audio.currentTime = 0;
                audio.play();
            }
        }
        return;
    }
    playNextSong();
}

function cycleRepeatMode(event) {
    if (event) event.stopPropagation();
    repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
    localStorage.setItem('player_repeat_mode', repeatMode);
    updateRepeatUI();
}

function updateRepeatUI() {
    const labels = {
        off: 'បិទ Repeat',
        all: 'Repeat ទាំងអស់',
        one: 'Repeat បទនេះ'
    };
    document.querySelectorAll('[data-repeat-button]').forEach(button => {
        button.classList.toggle('active', repeatMode !== 'off');
        button.setAttribute('aria-label', labels[repeatMode]);
        button.title = labels[repeatMode];
        if (button.id === 'fullRepeatButton') {
            const repeatText = repeatMode === 'all' ? 'Repeat All' : repeatMode === 'one' ? 'Repeat One' : 'Repeat';
            button.innerHTML = repeatMode === 'one'
                ? `<i class="fa-solid fa-repeat"></i><span>${repeatText}</span><small class="repeat-one-label">1</small>`
                : `<i class="fa-solid fa-repeat"></i><span>${repeatText}</span>`;
        } else {
            button.innerHTML = repeatMode === 'one'
                ? '<i class="fa-solid fa-repeat"></i><small class="repeat-one-label">1</small>'
                : '<i class="fa-solid fa-repeat"></i>';
        }
    });
}

function skipPlayback(seconds) {
    if (currentAudioType === 'youtube') {
        if (isYoutubeReady && ytPlayer.getCurrentTime && ytPlayer.seekTo) {
            const duration = ytPlayer.getDuration ? ytPlayer.getDuration() : 0;
            const nextTime = Math.max(0, Math.min(duration || Infinity, ytPlayer.getCurrentTime() + seconds));
            ytPlayer.seekTo(nextTime, true);
        }
        return;
    }

    const audio = document.getElementById('audioElement');
    if (!audio || !Number.isFinite(audio.duration)) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + seconds));
}

function togglePlaybackSpeedMenu(event) {
    if (event) event.stopPropagation();
    closeSleepTimerMenu();
    closePlayerMoreMenu();
    const menu = document.getElementById('playbackSpeedMenu');
    const button = document.getElementById('playbackSpeedButton');
    if (!menu || !button) return;
    const isOpen = menu.classList.toggle('show');
    button.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

function closePlaybackSpeedMenu() {
    const menu = document.getElementById('playbackSpeedMenu');
    const button = document.getElementById('playbackSpeedButton');
    if (menu) menu.classList.remove('show');
    if (button) button.setAttribute('aria-expanded', 'false');
}

function togglePlayerMoreMenu(event) {
    if (event) event.stopPropagation();
    closeSleepTimerMenu();
    closePlaybackSpeedMenu();
    const menu = document.getElementById('playerMoreMenu');
    const button = document.getElementById('playerMoreButton');
    if (!menu || !button) return;
    const isOpen = menu.classList.toggle('show');
    button.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

function closePlayerMoreMenu() {
    const menu = document.getElementById('playerMoreMenu');
    const button = document.getElementById('playerMoreButton');
    if (menu) menu.classList.remove('show');
    if (button) button.setAttribute('aria-expanded', 'false');
}

function applyPlaybackSpeed() {
    const audio = document.getElementById('audioElement');
    if (audio) audio.playbackRate = playbackSpeed;
    if (currentAudioType === 'youtube' && isYoutubeReady && ytPlayer.setPlaybackRate) {
        ytPlayer.setPlaybackRate(playbackSpeed);
    }
}

function setPlaybackSpeed(speed) {
    if (![0.75, 1, 1.25, 1.5].includes(Number(speed))) return;
    playbackSpeed = Number(speed);
    localStorage.setItem('player_playback_speed', String(playbackSpeed));
    applyPlaybackSpeed();
    updatePlaybackSpeedUI();
    closePlaybackSpeedMenu();
}

function updatePlaybackSpeedUI() {
    const label = document.getElementById('playbackSpeedLabel');
    if (label) label.textContent = `${playbackSpeed}x`;
    document.querySelectorAll('[data-speed]').forEach(button => {
        button.classList.toggle('active', Number(button.dataset.speed) === playbackSpeed);
    });
}

function playPrevSong(event) {
    if (event) event.stopPropagation();
    else if (window.event) window.event.stopPropagation();
    
    if (currentQueueIndex > 0) {
        playQueueIndex(currentQueueIndex - 1);
    }
}

function playQueueIndex(index) {
    const song = currentPlayQueue[index];
    if (!song) return;
    playFloatingAudio(song.id, null, true);
}

function openUpNextQueue() {
    renderUpNextQueue();
    const overlay = document.getElementById('upNextOverlay');
    if (overlay) {
        overlay.classList.add('active');
        overlay.setAttribute('aria-hidden', 'false');
    }
}

function closeUpNextQueue() {
    const overlay = document.getElementById('upNextOverlay');
    if (overlay) {
        overlay.classList.remove('active');
        overlay.setAttribute('aria-hidden', 'true');
    }
}

function renderUpNextQueue() {
    const currentContainer = document.getElementById('upNextCurrent');
    const list = document.getElementById('upNextList');
    const emptyMessage = document.getElementById('upNextEmpty');
    if (!currentContainer || !list || !emptyMessage) return;

    updateUpNextCount();
    currentContainer.replaceChildren();
    list.replaceChildren();

    const currentSong = currentPlayQueue[currentQueueIndex];
    if (currentSong) {
        const label = document.createElement('span');
        label.className = 'up-next-current-label';
        label.textContent = 'កំពុងចាក់';
        const title = document.createElement('strong');
        title.textContent = currentSong.title || 'មិនស្គាល់ចំណងជើង';
        const artist = document.createElement('span');
        artist.textContent = currentSong.artist || 'មិនស្គាល់សិល្បករ';
        currentContainer.append(label, title, artist);
    }

    for (let index = currentQueueIndex + 1; index < currentPlayQueue.length; index += 1) {
        const song = currentPlayQueue[index];
        const item = document.createElement('li');
        item.className = 'up-next-item';

        const playButton = document.createElement('button');
        playButton.type = 'button';
        playButton.className = 'up-next-song';
        playButton.setAttribute('aria-label', `ចាក់ ${song.title || 'បទចម្រៀង'}`);
        playButton.addEventListener('click', () => playQueueIndex(index));

        const title = document.createElement('strong');
        title.textContent = song.title || 'មិនស្គាល់ចំណងជើង';
        const artist = document.createElement('span');
        artist.textContent = song.artist || 'មិនស្គាល់សិល្បករ';
        playButton.append(title, artist);

        const reorderControls = document.createElement('div');
        reorderControls.className = 'up-next-reorder';

        const moveUpButton = document.createElement('button');
        moveUpButton.type = 'button';
        moveUpButton.title = 'ផ្លាស់ទីឡើងលើ';
        moveUpButton.setAttribute('aria-label', `ផ្លាស់ទី ${song.title || 'បទចម្រៀង'} ឡើងលើ`);
        moveUpButton.disabled = index === currentQueueIndex + 1;
        moveUpButton.innerHTML = '<i class="fa-solid fa-chevron-up"></i>';
        moveUpButton.addEventListener('click', () => moveQueuedSong(index, -1));

        const moveDownButton = document.createElement('button');
        moveDownButton.type = 'button';
        moveDownButton.title = 'ផ្លាស់ទីចុះក្រោម';
        moveDownButton.setAttribute('aria-label', `ផ្លាស់ទី ${song.title || 'បទចម្រៀង'} ចុះក្រោម`);
        moveDownButton.disabled = index === currentPlayQueue.length - 1;
        moveDownButton.innerHTML = '<i class="fa-solid fa-chevron-down"></i>';
        moveDownButton.addEventListener('click', () => moveQueuedSong(index, 1));

        reorderControls.append(moveUpButton, moveDownButton);
        item.append(playButton, reorderControls);
        list.appendChild(item);
    }

    emptyMessage.hidden = currentQueueIndex >= 0 && currentQueueIndex < currentPlayQueue.length - 1;
}

function moveQueuedSong(index, direction) {
    const destination = index + direction;
    if (index <= currentQueueIndex || destination <= currentQueueIndex || destination >= currentPlayQueue.length) return;

    const song = currentPlayQueue[index];
    currentPlayQueue[index] = currentPlayQueue[destination];
    currentPlayQueue[destination] = song;
    renderUpNextQueue();
}

function updateUpNextCount() {
    const count = document.getElementById('upNextCount');
    if (!count) return;
    const remaining = Math.max(0, currentPlayQueue.length - currentQueueIndex - 1);
    count.textContent = remaining > 99 ? '99+' : String(remaining);
    count.hidden = remaining === 0;
}

function toggleSleepTimerMenu(event) {
    if (event) event.stopPropagation();
    closePlaybackSpeedMenu();
    closePlayerMoreMenu();
    const menu = document.getElementById('sleepTimerMenu');
    const button = document.getElementById('sleepTimerButton');
    if (!menu || !button) return;

    const isOpen = menu.classList.toggle('show');
    button.setAttribute('aria-expanded', String(isOpen));
}

function closeSleepTimerMenu() {
    const menu = document.getElementById('sleepTimerMenu');
    const button = document.getElementById('sleepTimerButton');
    if (menu) menu.classList.remove('show');
    if (button) button.setAttribute('aria-expanded', 'false');
}

function updateSleepTimerUI() {
    const button = document.getElementById('sleepTimerButton');
    const status = document.getElementById('sleepTimerStatus');
    const cancelButton = document.getElementById('sleepTimerCancelButton');
    const timerIsActive = sleepTimerTimeout !== null;

    if (button) button.classList.toggle('active', timerIsActive);
    if (status) {
        status.hidden = !timerIsActive;
        status.textContent = timerIsActive ? `បានកំណត់ឲ្យឈប់ក្រោយ ${sleepTimerMinutes} នាទី` : '';
    }
    if (cancelButton) cancelButton.hidden = !timerIsActive;
}

function setSleepTimer(minutes) {
    if (![15, 30, 60].includes(minutes)) return;
    if (!currentPlayQueue[currentQueueIndex]) {
        showToast('សូមចាក់បទចម្រៀងជាមុនសិន', 'warning');
        closeSleepTimerMenu();
        return;
    }

    if (sleepTimerTimeout !== null) window.clearTimeout(sleepTimerTimeout);
    sleepTimerMinutes = minutes;
    sleepTimerTimeout = window.setTimeout(() => {
        sleepTimerTimeout = null;
        sleepTimerMinutes = 0;
        if (currentAudioType === 'youtube') {
            pendingYoutubeVideoId = null;
            if (isYoutubeReady && ytPlayer && ytPlayer.pauseVideo) ytPlayer.pauseVideo();
        } else {
            const audio = document.getElementById('audioElement');
            if (audio) audio.pause();
        }
        updatePlayButtons('<i class="fa-solid fa-play"></i>');
        updateSleepTimerUI();
        showToast('ដល់ម៉ោងកំណត់ បទចម្រៀងត្រូវបានផ្អាកហើយ', 'info');
    }, minutes * 60 * 1000);

    updateSleepTimerUI();
    closeSleepTimerMenu();
    showToast(`ម៉ោងគេងត្រូវបានកំណត់ ${minutes} នាទី`, 'success');
}

function clearSleepTimer(notify = false) {
    const timerWasActive = sleepTimerTimeout !== null;
    if (sleepTimerTimeout !== null) window.clearTimeout(sleepTimerTimeout);
    sleepTimerTimeout = null;
    sleepTimerMinutes = 0;
    updateSleepTimerUI();
    closeSleepTimerMenu();
    if (notify && timerWasActive) showToast('បានបិទម៉ោងគេង', 'info');
}

function openAppleFullScreenPlayer() {
    const player = document.getElementById('appleFullPlayer');
    if (player) {
        player.classList.add('active');
        history.pushState({ modal: true }, '', ''); // ចំណាំទុកក្នុងប្រវត្តិ
    }
    syncScreenWakeLock(Boolean(player && player.classList.contains('is-playing')));
}

function closeAppleFullScreenPlayer() {
    const player = document.getElementById('appleFullPlayer');
    if (player) {
        player.classList.remove('active');
        player.style.transform = ''; 
    }
    closeSleepTimerMenu();
    closePlaybackSpeedMenu();
    closePlayerMoreMenu();
    closeUpNextQueue();
    releaseWakeLock();
}

function closeAppleMiniPlayer(event) {
    if (event) event.stopPropagation();
    else if (window.event) window.event.stopPropagation();
    
    clearSleepTimer();
    pendingYoutubeVideoId = null;
    if (currentAudioType === 'youtube' && isYoutubeReady && ytPlayer.stopVideo) {
        ytPlayer.stopVideo();
    }
    const audio = document.getElementById('audioElement');
    if (audio) { audio.pause(); audio.src = ''; }
    
    const miniPlayer = document.getElementById('appleMiniPlayer');
    if (miniPlayer) miniPlayer.classList.remove('active'); 
    closeAppleFullScreenPlayer(); 
}

function formatTime(seconds) {
    if (isNaN(seconds) || !seconds) return "0:00";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function startYtProgress() {
    clearInterval(ytProgressTimer);
    ytProgressTimer = setInterval(() => {
        if (ytPlayer && ytPlayer.getCurrentTime && ytPlayer.getDuration) {
            const currentTime = ytPlayer.getCurrentTime() || 0;
            const duration = ytPlayer.getDuration() || 0;
            updateProgressBarUI(currentTime, duration);
        }
    }, 500);
}

function stopYtProgress() {
    clearInterval(ytProgressTimer);
}

function updateProgressBarUI(currentTime, duration) {
    const progressBar = document.getElementById('progressBar');
    const currentTimeDisplay = document.getElementById('currentTimeDisplay');
    const durationDisplay = document.getElementById('durationDisplay');

    if (!duration || duration <= 0) {
        if (currentTimeDisplay) currentTimeDisplay.innerText = "0:00";
        if (progressBar) {
            progressBar.value = 0;
            progressBar.style.background = `rgba(0,0,0,0.1)`;
            if(document.body.classList.contains('dark-mode')) {
                progressBar.style.background = `rgba(255,255,255,0.1)`;
            }
        }
        return; 
    }

    const percent = (currentTime / duration) * 100;
    
    if (progressBar) {
        progressBar.value = percent;
        progressBar.style.background = `linear-gradient(to right, var(--text) ${percent}%, rgba(0,0,0,0.1) ${percent}%)`;
        if(document.body.classList.contains('dark-mode')){
            progressBar.style.background = `linear-gradient(to right, var(--text) ${percent}%, rgba(255,255,255,0.1) ${percent}%)`;
        }
    }

    if (currentTimeDisplay) currentTimeDisplay.innerText = formatTime(currentTime);
    if (durationDisplay) durationDisplay.innerText = "-" + formatTime(duration - currentTime);
}

document.addEventListener('DOMContentLoaded', () => {
    const audio = document.getElementById('audioElement');
    const progressBar = document.getElementById('progressBar');
    const volumeBar = document.getElementById('volumeBar');
    repeatMode = ['off', 'all', 'one'].includes(localStorage.getItem('player_repeat_mode'))
        ? localStorage.getItem('player_repeat_mode')
        : 'off';
    updateRepeatUI();
    updatePlaybackSpeedUI();
    updateKeepScreenAwakeUI();
    applyPlaybackSpeed();

    if(audio) {
        audio.addEventListener('timeupdate', () => {
            if (currentAudioType === 'html5') {
                updateProgressBarUI(audio.currentTime, audio.duration);
            }
        });
        audio.addEventListener('waiting', () => {
            if (currentAudioType !== 'html5') return;
            const durationDisplay = document.getElementById('durationDisplay');
            if (durationDisplay) durationDisplay.innerText = 'កំពុងផ្ទុក...';
            updatePlayButtons('<i class="fa-solid fa-play"></i>');
        });
        audio.addEventListener('playing', () => {
            if (currentAudioType !== 'html5') return;
            updatePlayButtons('<i class="fa-solid fa-pause"></i>');
            updateProgressBarUI(audio.currentTime, audio.duration);
            const pendingSongId = audio.dataset.pendingHistorySongId;
            delete audio.dataset.pendingHistorySongId;
            recordCurrentSongInRecentHistory(pendingSongId);
        });
        audio.addEventListener('pause', () => {
            if (currentAudioType === 'html5') updatePlayButtons('<i class="fa-solid fa-play"></i>');
        });
        audio.addEventListener('ended', () => {
            if (currentAudioType === 'html5') handlePlaybackEnded();
        });
    }

    if(progressBar) {
        progressBar.addEventListener('input', (e) => {
            const percent = e.target.value / 100;
            if (currentAudioType === 'youtube') {
                if (isYoutubeReady && ytPlayer.getDuration) {
                    ytPlayer.seekTo(percent * ytPlayer.getDuration(), true);
                }
            } else {
                if(audio.duration) audio.currentTime = percent * audio.duration;
            }
        });
    }
    
    if(volumeBar) {
        volumeBar.addEventListener('input', (e) => {
            const vol = e.target.value;
            if (currentAudioType === 'youtube' && isYoutubeReady && ytPlayer.setVolume) ytPlayer.setVolume(vol);
            if (audio) audio.volume = vol / 100;
            
            volumeBar.style.background = `linear-gradient(to right, var(--text) ${vol}%, rgba(0,0,0,0.1) ${vol}%)`;
            if(document.body.classList.contains('dark-mode')){
                volumeBar.style.background = `linear-gradient(to right, var(--text) ${vol}%, rgba(255,255,255,0.1) ${vol}%)`;
            }
        });
    }

    const fullPlayer = document.getElementById('appleFullPlayer');
    if (fullPlayer) {
        let startY = 0;
        let isDragging = false;

        const handleDragStart = (e, y) => {
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.closest('button')) return;
            startY = y;
            isDragging = true;
            fullPlayer.style.transition = 'none';
        };

        const handleDragMove = (y) => {
            if (!isDragging) return;
            const distance = y - startY;
            if (distance > 0) fullPlayer.style.transform = `translateY(${distance}px)`;
        };

        const handleDragEnd = (y) => {
            if (!isDragging) return;
            isDragging = false;
            fullPlayer.style.transition = 'transform 0.4s cubic-bezier(0.4, 0, 0.2, 1)';
            
            if (y - startY > 100) closeAppleFullScreenPlayer(); 
            else fullPlayer.style.transform = ''; 
        };

        fullPlayer.addEventListener('touchstart', e => handleDragStart(e, e.touches[0].screenY), { passive: true });
        fullPlayer.addEventListener('touchmove', e => handleDragMove(e.touches[0].screenY), { passive: true });
        fullPlayer.addEventListener('touchend', e => handleDragEnd(e.changedTouches[0].screenY), { passive: true });

        fullPlayer.addEventListener('mousedown', e => handleDragStart(e, e.clientY));
        document.addEventListener('mousemove', e => handleDragMove(e.clientY));
        document.addEventListener('mouseup', e => handleDragEnd(e.clientY));
    }
});
// មុខងារសម្រាប់បញ្ជាប៊ូតុងទាំង ៣ ក្នុងផ្ទាំងចាក់ភ្លេង
function handlePlayerAction(actionType) {
    if (currentQueueIndex === -1) return;
    const songId = currentPlayQueue[currentQueueIndex].id;
    
    if (actionType === 'lyrics') { 
        closeAppleFullScreenPlayer(); 
        openFullScreenModal(songId); 
    }
    else if (actionType === 'share') { 
        shareSongImage(songId); 
    }
    else if (actionType === 'playlist') { 
        closeAppleFullScreenPlayer(); 
        openPlaylistChooserModal(songId); 
    }
}