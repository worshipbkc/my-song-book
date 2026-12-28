const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const settingsSource = fs.readFileSync(path.join(__dirname, '..', 'app-settings.js'), 'utf8');
const playUiSoundSource = appSource.match(/let uiSoundAudioContext = null;[\s\S]*?\ndocument\.addEventListener\('keydown', getUiSoundAudioContext, \{ once: true \}\);/)[0];
const showToastSource = appSource.match(/function showToast\(message, type = 'info', soundType = null\) \{[\s\S]*?\n\}/)[0];
const vibratePhoneSource = appSource.match(/function vibratePhone\(pattern = 50\) \{[\s\S]*?\n\}/)[0];
const vibrateUiFeedbackSource = appSource.match(/function vibrateUiFeedback\(type\) \{[\s\S]*?\n\}/)[0];
const getUiVibrationStyleSource = appSource.match(/function getUiVibrationStyle\(\) \{[\s\S]*?\n\}/)[0];
const toggleUiSoundsSource = settingsSource.match(/function toggleUiSoundsSetting\(el\) \{[\s\S]*?\n\}/)[0];
const toggleUiVibrationSource = settingsSource.match(/function toggleUiVibrationSetting\(el\) \{[\s\S]*?\n\}/)[0];
const setUiSoundVolumeSource = settingsSource.match(/function setUiSoundVolume\(value\) \{[\s\S]*?\n\}/)[0];
const setUiSoundStyleSource = settingsSource.match(/function setUiSoundStyle\(style\) \{[\s\S]*?\n\}/)[0];
const setUiVibrationStyleSource = settingsSource.match(/function setUiVibrationStyle\(style\) \{[\s\S]*?\n\}/)[0];
const resetUiFeedbackSettingsSource = settingsSource.match(/function resetUiFeedbackSettings\(\) \{[\s\S]*?\n\}/)[0];
const updateUiSoundSettingsSummarySource = settingsSource.match(/function updateUiSoundSettingsSummary\(\) \{[\s\S]*?\n\}/)[0];

test('UI sounds stay silent when disabled and for unrelated toast types', () => {
    let contextsCreated = 0;
    const context = vm.createContext({
        localStorage: { getItem: () => 'false' },
        window: {
            AudioContext: function() {
                contextsCreated += 1;
            }
        },
        document: { addEventListener() {} },
        console
    });

    vm.runInContext(playUiSoundSource, context);
    vm.runInContext('playUiSound("success"); playUiSound("info")', context);

    assert.equal(contextsCreated, 0);
});

test('success UI sound plays a gentle two-note cue', () => {
    const frequencies = [];
    const oscillators = [];
    const peaks = [];
    const audioContext = {
        state: 'running',
        currentTime: 0,
        destination: {},
        createOscillator() {
            const oscillator = {
                frequency: { setValueAtTime: frequency => frequencies.push(frequency) },
                connect() {},
                start() {},
                stop() {}
            };
            oscillators.push(oscillator);
            return oscillator;
        },
        createGain() {
            return {
                gain: {
                    setValueAtTime() {},
                    exponentialRampToValueAtTime(value) { peaks.push(value); }
                },
                connect() {}
            };
        }
    };
    const context = vm.createContext({
        localStorage: { getItem: () => null },
        window: { AudioContext: function() { return audioContext; } },
        document: { addEventListener() {} },
        console
    });

    vm.runInContext(playUiSoundSource, context);
    vm.runInContext('playUiSound("success")', context);

    assert.equal(oscillators.length, 2);
    assert.deepEqual(frequencies, [587, 784]);
    assert.deepEqual(peaks, [0.12, 0.0001, 0.12, 0.0001]);
});

test('sound style and volume preferences change the emitted cue', () => {
    const frequencies = [];
    const waveforms = [];
    const peaks = [];
    const audioContext = {
        state: 'running',
        currentTime: 0,
        destination: {},
        createOscillator() {
            return {
                type: '',
                frequency: { setValueAtTime: frequency => frequencies.push(frequency) },
                connect() {},
                start() {},
                stop() {
                    waveforms.push(this.type);
                }
            };
        },
        createGain() {
            return {
                gain: {
                    setValueAtTime() {},
                    exponentialRampToValueAtTime(value) { peaks.push(value); }
                },
                connect() {}
            };
        }
    };
    const preferences = new Map([
        ['ui_sounds_volume', '50'],
        ['ui_sounds_style', 'soft']
    ]);
    const context = vm.createContext({
        localStorage: { getItem: key => preferences.get(key) || null },
        window: { AudioContext: function() { return audioContext; } },
        document: { addEventListener() {} },
        console
    });

    vm.runInContext(playUiSoundSource, context);
    vm.runInContext('playUiSound("success")', context);

    assert.deepEqual(frequencies, [587 * 0.82, 784 * 0.82]);
    assert.deepEqual(waveforms, ['sine', 'sine']);
    assert.deepEqual(peaks, [0.07, 0.0001, 0.07, 0.0001]);
});

test('create and delete UI sounds use distinct short cues', () => {
    const frequencies = [];
    const audioContext = {
        state: 'running',
        currentTime: 0,
        destination: {},
        createOscillator() {
            return {
                frequency: { setValueAtTime: frequency => frequencies.push(frequency) },
                connect() {},
                start() {},
                stop() {}
            };
        },
        createGain() {
            return {
                gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
                connect() {}
            };
        }
    };
    const context = vm.createContext({
        localStorage: { getItem: () => null },
        window: { AudioContext: function() { return audioContext; } },
        document: { addEventListener() {} },
        console
    });

    vm.runInContext(playUiSoundSource, context);
    vm.runInContext('playUiSound("create"); playUiSound("delete")', context);

    assert.deepEqual(frequencies, [880, 523, 349]);
});

test('create, delete, success, and error use distinct vibration patterns', () => {
    const patterns = [];
    const preferences = new Map();
    const context = vm.createContext({
        localStorage: {
            getItem: key => preferences.get(key) || null
        },
        navigator: { vibrate: pattern => patterns.push(pattern) }
    });

    vm.runInContext(
        `${vibratePhoneSource}\n${vibrateUiFeedbackSource}\n${getUiVibrationStyleSource}`,
        context
    );
    vm.runInContext(
        'vibrateUiFeedback("create"); vibrateUiFeedback("delete"); vibrateUiFeedback("success"); vibrateUiFeedback("error")',
        context
    );
    assert.deepEqual(JSON.parse(JSON.stringify(patterns)), [[15], [15, 25, 15], [20], [45, 25, 45]]);

    preferences.set('ui_vibration_style', 'standard');
    vm.runInContext('vibrateUiFeedback("create")', context);
    assert.deepEqual(JSON.parse(JSON.stringify(patterns[4])), [25]);

    preferences.set('ui_vibration_enabled', 'false');
    vm.runInContext('vibrateUiFeedback("success")', context);
    assert.equal(patterns.length, 5);
});

test('toast feedback plays the sound requested by the completed action', () => {
    const soundsPlayed = [];
    const vibrationsPlayed = [];
    const container = { appendChild() {} };
    const toast = {
        classList: { add() {}, remove() {} },
        querySelector() { return { textContent: '' }; }
    };
    const context = vm.createContext({
        document: {
            getElementById: () => container,
            createElement: () => toast
        },
        setTimeout() {},
        playUiSound: type => soundsPlayed.push(type),
        vibrateUiFeedback: type => vibrationsPlayed.push(type)
    });

    vm.runInContext(showToastSource, context);
    vm.runInContext(
        'showToast("created", "success", "create"); showToast("deleted", "success", "delete")',
        context
    );

    assert.deepEqual(soundsPlayed, ['create', 'delete']);
    assert.deepEqual(vibrationsPlayed, ['create', 'delete']);
});

test('UI sound setting persists state and previews sound only when enabled', () => {
    const values = new Map();
    const soundsPlayed = [];
    values.set('ui_sounds_enabled', 'false');
    const toggle = {
        classList: { toggle(_className, active) { this.active = active; } },
        setAttribute(name, value) { this[name] = value; }
    };
    const context = vm.createContext({
        localStorage: {
            getItem: key => values.get(key) || null,
            setItem: (key, value) => values.set(key, value)
        },
        playUiSound: type => soundsPlayed.push(type),
        updateUiSoundSettingsSummary() {}
    });

    vm.runInContext(toggleUiSoundsSource, context);
    context.toggle = toggle;
    vm.runInContext('toggleUiSoundsSetting(toggle)', context);
    assert.equal(values.get('ui_sounds_enabled'), 'true');
    assert.equal(toggle.classList.active, true);
    assert.equal(toggle['aria-checked'], 'true');
    assert.deepEqual(soundsPlayed, ['success']);

    vm.runInContext('toggleUiSoundsSetting(toggle)', context);
    assert.equal(values.get('ui_sounds_enabled'), 'false');
    assert.equal(toggle.classList.active, false);
    assert.equal(toggle['aria-checked'], 'false');
    assert.deepEqual(soundsPlayed, ['success']);
});

test('vibration setting persists its state and previews only when enabled', () => {
    const values = new Map([['ui_vibration_enabled', 'false']]);
    const patterns = [];
    const summary = { textContent: '' };
    const toggle = {
        classList: { toggle(_className, active) { this.active = active; } },
        setAttribute(name, value) { this[name] = value; }
    };
    const context = vm.createContext({
        localStorage: {
            getItem: key => values.get(key) || null,
            setItem: (key, value) => values.set(key, value)
        },
        document: { getElementById: () => summary },
        getUiSoundVolume: () => 60,
        vibratePhone: pattern => patterns.push(pattern)
    });

    vm.runInContext(`${updateUiSoundSettingsSummarySource}\n${toggleUiVibrationSource}`, context);
    context.toggle = toggle;
    vm.runInContext('toggleUiVibrationSetting(toggle)', context);
    assert.equal(values.get('ui_vibration_enabled'), 'true');
    assert.equal(toggle.classList.active, true);
    assert.equal(toggle['aria-checked'], 'true');
    assert.equal(summary.textContent, 'សម្លេង 60% · រំញ័រ បើក');
    assert.deepEqual(patterns, [25]);

    vm.runInContext('toggleUiVibrationSetting(toggle)', context);
    assert.equal(values.get('ui_vibration_enabled'), 'false');
    assert.equal(toggle.classList.active, false);
    assert.equal(toggle['aria-checked'], 'false');
    assert.deepEqual(patterns, [25]);
});

test('sound volume and sound/vibration styles are saved and invalid styles are ignored', () => {
    const values = new Map();
    const volumeLabel = { textContent: '' };
    const summary = { textContent: '' };
    const context = vm.createContext({
        localStorage: {
            getItem: key => values.get(key) || null,
            setItem: (key, value) => values.set(key, value)
        },
        document: {
            getElementById(id) {
                return id === 'uiSoundVolumeValue' ? volumeLabel : summary;
            }
        },
        getUiSoundVolume: () => Number(values.get('ui_sounds_volume') || 60)
    });

    vm.runInContext(
        `${updateUiSoundSettingsSummarySource}\n${setUiSoundVolumeSource}\n${setUiSoundStyleSource}\n${setUiVibrationStyleSource}`,
        context
    );
    vm.runInContext(
        'setUiSoundVolume("75"); setUiSoundStyle("bright"); setUiSoundStyle("unknown"); setUiVibrationStyle("standard"); setUiVibrationStyle("unknown")',
        context
    );

    assert.equal(values.get('ui_sounds_volume'), '75');
    assert.equal(volumeLabel.textContent, '75%');
    assert.equal(summary.textContent, 'សម្លេង 75% · រំញ័រ បើក');
    assert.equal(values.get('ui_sounds_style'), 'bright');
    assert.equal(values.get('ui_vibration_style'), 'standard');
});

test('reset restores sound and light vibration defaults and refreshes the controls', () => {
    const values = new Map([
        ['ui_sounds_enabled', 'false'],
        ['ui_sounds_volume', '100'],
        ['ui_sounds_style', 'bright'],
        ['ui_vibration_enabled', 'false'],
        ['ui_vibration_style', 'standard']
    ]);
    let settingsRefreshed = 0;
    const toasts = [];
    const context = vm.createContext({
        localStorage: {
            setItem: (key, value) => values.set(key, value)
        },
        applySettingsToggles() { settingsRefreshed += 1; },
        showToast: (...args) => toasts.push(args)
    });

    vm.runInContext(resetUiFeedbackSettingsSource, context);
    vm.runInContext('resetUiFeedbackSettings()', context);

    assert.deepEqual(Object.fromEntries(values), {
        ui_sounds_enabled: 'true',
        ui_sounds_volume: '60',
        ui_sounds_style: 'standard',
        ui_vibration_enabled: 'true',
        ui_vibration_style: 'light'
    });
    assert.equal(settingsRefreshed, 1);
    assert.equal(toasts.length, 1);
    assert.equal(toasts[0][1], 'success');
});
