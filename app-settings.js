function toggleDarkModeSetting(el) {
    el.classList.toggle('active');
    toggleDarkMode();
}

function toggleDarkMode() {
    document.body.classList.toggle('dark-mode'); const isDark = document.body.classList.contains('dark-mode');
    localStorage.setItem('theme_mode', isDark ? 'dark' : 'light');
    localStorage.setItem('theme_preference', isDark ? 'dark' : 'light');
    applyStoredTheme();
}

function applySettingsToggles() {
    const themePreference = getThemePreference();
    const themeSelect = document.getElementById('themePreferenceSelect');
    const backgroundSelect = document.getElementById('backgroundPreferenceSelect');
    const bannerSelect = document.getElementById('bannerPreferenceSelect');

    const themeToggle = document.getElementById('settingThemeToggle');
    const wakeToggle = document.getElementById('settingWakeToggle');
    const uiSoundsToggle = document.getElementById('settingUiSoundsToggle');
    const uiVibrationToggle = document.getElementById('settingUiVibrationToggle');
    const uiVibrationStyleSelect = document.getElementById('uiVibrationStyleSelect');
    const uiSoundVolume = document.getElementById('uiSoundVolume');
    const uiSoundStyleSelect = document.getElementById('uiSoundStyleSelect');
    const playbackSpeedSelect = document.getElementById('settingPlaybackSpeed');
    const keepScreenAwake = localStorage.getItem('keep_screen_awake') !== 'false';
    const uiSoundsEnabled = localStorage.getItem('ui_sounds_enabled') !== 'false';
    const uiVibrationEnabled = localStorage.getItem('ui_vibration_enabled') !== 'false';
    const uiSoundsVolume = getUiSoundVolume();
    const savedPlaybackSpeed = Number(localStorage.getItem('player_playback_speed')) || 1;
    if (themeToggle) themeToggle.classList.toggle('active', themePreference === 'dark');
    if (uiSoundsToggle) {
        uiSoundsToggle.classList.toggle('active', uiSoundsEnabled);
        uiSoundsToggle.setAttribute('aria-checked', uiSoundsEnabled ? 'true' : 'false');
    }
    if (uiVibrationToggle) {
        uiVibrationToggle.classList.toggle('active', uiVibrationEnabled);
        uiVibrationToggle.setAttribute('aria-checked', uiVibrationEnabled ? 'true' : 'false');
    }
    if (uiVibrationStyleSelect) uiVibrationStyleSelect.value = getUiVibrationStyle();
    if (uiSoundVolume) uiSoundVolume.value = String(uiSoundsVolume);
    if (uiSoundStyleSelect) uiSoundStyleSelect.value = getUiSoundStyle();
    const uiSoundVolumeValue = document.getElementById('uiSoundVolumeValue');
    if (uiSoundVolumeValue) uiSoundVolumeValue.textContent = `${uiSoundsVolume}%`;
    updateUiSoundSettingsSummary();
    if (wakeToggle) {
        wakeToggle.classList.toggle('active', keepScreenAwake);
        wakeToggle.setAttribute('aria-checked', keepScreenAwake ? 'true' : 'false');
    }
    if (playbackSpeedSelect) playbackSpeedSelect.value = String(savedPlaybackSpeed);
    if (themeSelect) themeSelect.value = themePreference;
    if (backgroundSelect) backgroundSelect.value = getBackgroundPreference();
    if (bannerSelect) bannerSelect.value = getBannerPreference();

    const themeSummary = document.getElementById('themeSettingsSummary');
    if (themeSummary) {
        const themeLabels = {
            auto: 'ស្វ័យប្រវត្តិ',
            light: 'ពណ៌ស',
            dark: 'ពណ៌ខ្មៅ',
            christmas: 'បុណ្យណូអែល'
        };
        themeSummary.textContent = themeLabels[themePreference] || themeLabels.auto;
    }

    if (localStorage.getItem('setting_autoscroll') === 'true') {
        const scrollToggle = document.getElementById('settingScrollToggle');
        if (scrollToggle) scrollToggle.classList.add('active');
    }

}

function toggleKeepScreenAwakeSetting(el) {
    if (typeof toggleKeepScreenAwake === 'function') toggleKeepScreenAwake();
    const keepScreenAwake = localStorage.getItem('keep_screen_awake') !== 'false';
    if (el) {
        el.classList.toggle('active', keepScreenAwake);
        el.setAttribute('aria-checked', keepScreenAwake ? 'true' : 'false');
    }
}

function toggleUiSoundsSetting(el) {
    const enabled = localStorage.getItem('ui_sounds_enabled') === 'false';
    localStorage.setItem('ui_sounds_enabled', enabled ? 'true' : 'false');
    if (el) {
        el.classList.toggle('active', enabled);
        el.setAttribute('aria-checked', enabled ? 'true' : 'false');
    }
    updateUiSoundSettingsSummary();
    if (enabled && typeof playUiSound === 'function') playUiSound('success');
}

function toggleUiVibrationSetting(el) {
    const enabled = localStorage.getItem('ui_vibration_enabled') === 'false';
    localStorage.setItem('ui_vibration_enabled', enabled ? 'true' : 'false');
    if (el) {
        el.classList.toggle('active', enabled);
        el.setAttribute('aria-checked', enabled ? 'true' : 'false');
    }
    updateUiSoundSettingsSummary();
    if (enabled && typeof vibratePhone === 'function') vibratePhone(25);
}

function previewUiVibration() {
    if (typeof vibrateUiFeedback === 'function') vibrateUiFeedback('success');
}

function previewUiSound() {
    if (typeof playUiSound === 'function') playUiSound('success');
}

function setUiVibrationStyle(style) {
    if (!['light', 'standard'].includes(style)) return;
    localStorage.setItem('ui_vibration_style', style);
}

function resetUiFeedbackSettings() {
    localStorage.setItem('ui_sounds_enabled', 'true');
    localStorage.setItem('ui_sounds_volume', '60');
    localStorage.setItem('ui_sounds_style', 'standard');
    localStorage.setItem('ui_vibration_enabled', 'true');
    localStorage.setItem('ui_vibration_style', 'light');
    applySettingsToggles();
    showToast('បានស្ដារការកំណត់សម្លេង និងរំញ័រទៅលំនាំដើម', 'success');
}

function updateUiSoundSettingsSummary() {
    const summary = document.getElementById('uiSoundsSettingsSummary');
    if (!summary) return;
    const soundStatus = localStorage.getItem('ui_sounds_enabled') !== 'false'
        ? `សម្លេង ${getUiSoundVolume()}%`
        : 'សម្លេង បិទ';
    const vibrationStatus = localStorage.getItem('ui_vibration_enabled') !== 'false'
        ? 'រំញ័រ បើក'
        : 'រំញ័រ បិទ';
    summary.textContent = `${soundStatus} · ${vibrationStatus}`;
}

function setUiSoundVolume(value) {
    const parsedVolume = Number(value);
    if (!Number.isFinite(parsedVolume)) return;
    const volume = Math.round(Math.max(0, Math.min(100, parsedVolume)));
    localStorage.setItem('ui_sounds_volume', String(volume));
    const volumeValue = document.getElementById('uiSoundVolumeValue');
    if (volumeValue) volumeValue.textContent = `${volume}%`;
    updateUiSoundSettingsSummary();
}

function setUiSoundStyle(style) {
    if (!['standard', 'soft', 'bright'].includes(style)) return;
    localStorage.setItem('ui_sounds_style', style);
}

function setSettingPlaybackSpeed(speed) {
    if (typeof setPlaybackSpeed === 'function') setPlaybackSpeed(Number(speed));
    const select = document.getElementById('settingPlaybackSpeed');
    if (select) select.value = String(Number(speed));
}

function handleSettingsToggleKey(event, setting) {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    if (setting === 'wake') toggleKeepScreenAwakeSetting(event.currentTarget);
    if (setting === 'sounds') toggleUiSoundsSetting(event.currentTarget);
    if (setting === 'vibration') toggleUiVibrationSetting(event.currentTarget);
}

function openThemeSettingsModal() {
    applySettingsToggles();
    openModal('themeSettingsModal');
}

function openUiSoundsSettingsModal() {
    applySettingsToggles();
    openModal('uiSoundsSettingsModal');
}

function getThemePreference() {
    const preference = localStorage.getItem('theme_preference');
    if (['auto', 'light', 'dark', 'christmas'].includes(preference)) return preference;
    return localStorage.getItem('theme_mode') === 'dark' ? 'dark' : 'auto';
}

function getBackgroundPreference() {
    const preference = localStorage.getItem('background_preference');
    return ['default', 'warm', 'blue', 'purple'].includes(preference) ? preference : 'default';
}

function getBannerPreference() {
    const preference = localStorage.getItem('banner_preference');
    return ['default', 'christmas', 'worship'].includes(preference) ? preference : 'default';
}

function applySongCompactMode() {
    let preference = localStorage.getItem('song_compact_mode');
    if (preference === null) {
        const previousPreference = localStorage.getItem('display_style');
        if (previousPreference !== null) {
            preference = previousPreference === 'compact' ? 'true' : 'false';
            localStorage.setItem('song_compact_mode', preference);
            localStorage.removeItem('display_style');
        }
    }

    const isCompact = preference === 'true';
    document.body.classList.toggle('songs-compact', isCompact);
    const compactToggle = document.getElementById('songCompactToggle');
    if (compactToggle) {
        const label = isCompact ? 'បិទ Compact' : 'បើក Compact';
        compactToggle.setAttribute('aria-pressed', isCompact ? 'true' : 'false');
        compactToggle.setAttribute('aria-label', label);
        compactToggle.title = label;
    }
}

applySongCompactMode();

function toggleSongCompactMode() {
    const isCompact = localStorage.getItem('song_compact_mode') === 'true';
    localStorage.setItem('song_compact_mode', isCompact ? 'false' : 'true');
    applySongCompactMode();
}

function applyStoredTheme() {
    const preference = getThemePreference();
    document.body.classList.toggle('dark-mode', preference === 'dark');
    applyChristmasSeasonalTheme();
    applySettingsToggles();
}

function setThemePreference(preference) {
    if (!['auto', 'light', 'dark', 'christmas'].includes(preference)) return;
    localStorage.setItem('theme_preference', preference);
    localStorage.setItem('theme_mode', preference === 'dark' ? 'dark' : 'light');
    applyStoredTheme();
}

function applyBackgroundPreference() {
    const preference = getBackgroundPreference();
    document.body.classList.remove('background-warm', 'background-blue', 'background-purple');
    if (preference !== 'default') document.body.classList.add(`background-${preference}`);
}

function setBackgroundPreference(preference) {
    if (!['default', 'warm', 'blue', 'purple'].includes(preference)) return;
    localStorage.setItem('background_preference', preference);
    applyBackgroundPreference();
}

function applyBannerPreference() {
    const heroBackground = document.querySelector('.home-hero-bg');
    if (!heroBackground) return;

    const preference = getBannerPreference();
    const bannerUrls = {
        christmas: 'https://lh3.googleusercontent.com/d/1bEbbSaKPbwR6kG5IO_0IKK0aVoKXH5mm',
        worship: 'https://lh3.googleusercontent.com/d/1uC1NBbg4aeUmE9DnSv2DPnxOO6T3DiZe'
    };

    heroBackground.style.backgroundImage = preference === 'default'
        ? ''
        : `url("${bannerUrls[preference]}")`;
}

function setBannerPreference(preference) {
    if (!['default', 'christmas', 'worship'].includes(preference)) return;
    localStorage.setItem('banner_preference', preference);
    applyBannerPreference();
}

function applyChristmasSeasonalTheme(date = new Date()) {
    const preference = getThemePreference();
    const isChristmas = preference === 'christmas'
        || (preference === 'auto' && isChristmasSeason(date));
    document.body.classList.toggle('christmas-theme', isChristmas);

    const heroTag = document.getElementById('homeHeroTag');
    const heroButton = document.getElementById('homeHeroCta');
    const themeColor = document.querySelector('meta[name="theme-color"]');

    if (heroTag) heroTag.innerText = isChristmas ? 'រដូវកាលបុណ្យណូអែល' : 'ខគម្ពីរប្រចាំថ្ងៃ';
    if (heroButton) {
        heroButton.innerHTML = isChristmas
            ? '<i class="fa-solid fa-music"></i> ស្តាប់ចម្រៀងបុណ្យណូអែល'
            : '<i class="fa-solid fa-music"></i> ស្វែងរកបទចម្រៀង';
    }
    if (themeColor) themeColor.content = isChristmas ? '#14532d' : '#2563eb';
}

function scheduleNextSeasonalThemeChange() {
    const now = new Date();
    const nextChange = now.getMonth() === 11
        ? new Date(now.getFullYear() + 1, 0, 1)
        : new Date(now.getFullYear(), 11, 1);
    const delay = Math.min(nextChange.getTime() - now.getTime(), 2147483647);

    window.setTimeout(() => {
        applyChristmasSeasonalTheme();
        scheduleNextSeasonalThemeChange();
    }, delay);
}
