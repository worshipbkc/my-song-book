function isStoredPlaylistMap(value) {
    return value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.entries(value).every(([name, songIds]) =>
            name.length > 0 &&
            !['__proto__', 'constructor', 'prototype'].includes(name) &&
            Array.isArray(songIds) &&
            songIds.every(songId => typeof songId === 'string')
        );
}

function isStoredStringArray(value) {
    return Array.isArray(value) && value.every(item => typeof item === 'string');
}

function readStoredJson(key, fallback, isValid = () => true) {
    try {
        const storedValue = localStorage.getItem(key);
        if (storedValue === null) return fallback;
        const parsedValue = JSON.parse(storedValue);
        if (!isValid(parsedValue)) throw new TypeError('Stored value has an invalid shape');
        return parsedValue;
    } catch (error) {
        console.warn(`Unable to read local data "${key}"; using the default value.`, error);
        return fallback;
    }
}

function writeStoredJson(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (error) {
        console.error(`Unable to save local data "${key}":`, error);
        if (typeof showToast === 'function') {
            showToast('មិនអាចរក្សាទុកទិន្នន័យលើឧបករណ៍បានទេ សូមពិនិត្យទំហំផ្ទុក', 'warning');
        }
        return false;
    }
}
