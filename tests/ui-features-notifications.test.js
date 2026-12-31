const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'ui-features.js'), 'utf8');
const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const indexSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const styleSource = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
const context = vm.createContext({
    document: { addEventListener() {} },
    window: {},
    console,
    escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    },
    isAdmin: false
});
vm.runInContext(source, context);

test('bell notification screen contains announcements without a songs tab', () => {
    assert.match(indexSource, /id="modNewsList"/);
    assert.doesNotMatch(indexSource, /modTabSongs|modContentSongs|modSongsList/);
    assert.doesNotMatch(source, /renderModernNewSongs\(\);/);
    assert.doesNotMatch(appSource, /renderModernNewSongs/);
});

test('new-song updates do not activate the bell notification dot', () => {
    const notificationFunction = appSource.match(
        /function checkNewSongsNotification\(\) \{[\s\S]*?\n\}/
    );
    assert.ok(notificationFunction);

    const dot = { style: { display: 'none' } };
    const badge = { innerText: '', style: { display: 'none' } };
    const notificationContext = vm.createContext({
        songsList: [{ createdAt: { seconds: 200 } }],
        localStorage: { getItem: () => '100' },
        document: {
            getElementById(id) {
                return id === 'navNotifDot' ? dot : id === 'settingsNotifBadge' ? badge : null;
            }
        }
    });
    vm.runInContext(notificationFunction[0], notificationContext);
    vm.runInContext('checkNewSongsNotification()', notificationContext);

    assert.equal(dot.style.display, 'none');
    assert.equal(badge.innerText, '1 ថ្មី');
    assert.equal(badge.style.display, 'inline-block');
});

test('notification messages expose edit and delete controls to admins only', () => {
    const message = {
        id: 'notice-1',
        data: () => ({ text: 'Update notice', editedAt: true })
    };

    context.message = message;
    context.isAdmin = true;
    const adminCard = vm.runInContext('renderModernNotificationMessage(message, "ថ្ងៃនេះ")', context);

    assert.match(adminCard, /data-message-action="edit"/);
    assert.match(adminCard, /data-message-action="delete"/);
    assert.match(adminCard, /បានកែ/);

    context.isAdmin = false;
    const publicCard = vm.runInContext('renderModernNotificationMessage(message, "ថ្ងៃនេះ")', context);
    assert.doesNotMatch(publicCard, /data-message-action=/);
});

test('notification background scroll is locked and restored after closing', () => {
    const scrollCalls = [];
    const body = {
        style: {
            position: 'relative',
            top: '8px',
            left: '',
            right: '',
            width: '95%',
            overflow: 'auto'
        }
    };
    const actionContext = vm.createContext({
        document: { body, addEventListener() {} },
        window: {
            scrollY: 240,
            scrollTo(x, y) {
                scrollCalls.push([x, y]);
            }
        },
        console
    });
    vm.runInContext(source, actionContext);

    vm.runInContext('lockModernNotifBackgroundScroll()', actionContext);
    assert.equal(body.style.position, 'fixed');
    assert.equal(body.style.top, '-240px');
    assert.equal(body.style.overflow, 'hidden');

    vm.runInContext('unlockModernNotifBackgroundScroll()', actionContext);
    assert.equal(body.style.position, 'relative');
    assert.equal(body.style.top, '8px');
    assert.equal(body.style.width, '95%');
    assert.deepEqual(scrollCalls, [[0, 240]]);
});

test('notification screen is moved out of transformed app views before opening', () => {
    const appView = { name: 'app-view' };
    const body = {
        appendChild(screen) {
            screen.parentElement = body;
        }
    };
    const screen = { parentElement: appView };
    const actionContext = vm.createContext({
        document: { body, addEventListener() {} },
        window: {},
        console
    });
    vm.runInContext(source, actionContext);

    actionContext.screen = screen;
    vm.runInContext('portalModernNotifScreen(screen)', actionContext);

    assert.equal(screen.parentElement, body);
});

test('notification uses full dynamic viewport except while the keyboard is open', () => {
    const properties = {
        '--modern-notif-viewport-height': '700px',
        '--modern-notif-viewport-top': '10px'
    };
    const screen = {
        style: {
            display: 'flex',
            setProperty(name, value) {
                properties[name] = value;
            },
            removeProperty(name) {
                delete properties[name];
            }
        },
        classList: {
            toggle(name, enabled) {
                this[name] = enabled;
            }
        }
    };
    const messageInput = {};
    const mentionSearch = {};
    const viewport = { height: 780, offsetTop: 0 };
    const elements = {
        modernNotifScreen: screen,
        modAdminMsgInput: messageInput,
        modSongMentionSearch: mentionSearch
    };
    const actionContext = vm.createContext({
        document: {
            activeElement: null,
            addEventListener() {},
            getElementById(id) {
                return elements[id] || null;
            }
        },
        window: {
            visualViewport: viewport,
            screen: { height: 1000 },
            innerHeight: 900
        },
        console
    });
    vm.runInContext(source, actionContext);

    vm.runInContext('syncModernNotifViewport()', actionContext);
    assert.equal(properties['--modern-notif-viewport-height'], undefined);
    assert.equal(screen.classList['keyboard-open'], false);

    actionContext.document.activeElement = messageInput;
    viewport.height = 600;
    viewport.offsetTop = 15;
    vm.runInContext('syncModernNotifViewport()', actionContext);
    assert.equal(properties['--modern-notif-viewport-height'], '600px');
    assert.equal(properties['--modern-notif-viewport-top'], '15px');
    assert.equal(screen.classList['keyboard-open'], true);

    actionContext.document.activeElement = mentionSearch;
    viewport.height = 560;
    viewport.offsetTop = 24;
    vm.runInContext('syncModernNotifViewport()', actionContext);
    assert.equal(properties['--modern-notif-viewport-height'], '560px');
    assert.equal(properties['--modern-notif-viewport-top'], '24px');
});

test('notification chat opens from the floating control and closes cleanly', () => {
    const calls = [];
    const screen = {
        dataset: { activeTab: 'news' },
        classList: {
            add(name) {
                calls.push(['add', name]);
            },
            remove(name) {
                calls.push(['remove', name]);
            }
        }
    };
    const button = {
        setAttribute(name, value) {
            calls.push(['attribute', name, value]);
        }
    };
    const actionContext = vm.createContext({
        document: {
            activeElement: {},
            addEventListener() {},
            getElementById(id) {
                return id === 'modernNotifScreen' ? screen :
                    id === 'modernNotifChatFab' ? button : null;
            }
        },
        window: {},
        console
    });
    vm.runInContext(source, actionContext);

    vm.runInContext('openModernNotifComposer()', actionContext);
    vm.runInContext('closeModernNotifComposer()', actionContext);

    assert.deepEqual(calls, [
        ['add', 'chat-open'],
        ['attribute', 'aria-expanded', 'true'],
        ['remove', 'chat-open'],
        ['attribute', 'aria-expanded', 'false']
    ]);
});

test('notification message content is escaped before rendering', () => {
    const card = vm.runInContext(
        'renderModernNotificationMessage({ id: "notice-2", data: () => ({ text: "<script>alert(1)</script>" }) }, "ថ្ងៃនេះ")',
        context
    );

    assert.match(card, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(card, /<script>/);
});

test('notification cards show the linked song status and one overflow menu', () => {
    context.isAdmin = true;
    const card = vm.runInContext(
        'renderModernNotificationMessage({ id: "notice-4", data: () => ({ text: "Song update", songId: "song-1", songTitle: "បទថ្មី", songStatus: "pending" }) }, "ថ្ងៃនេះ")',
        context
    );

    assert.match(card, /បទថ្មី/);
    assert.match(card, /មិនទាន់កែ/);
    assert.match(card, /data-message-action="menu"/);
    assert.match(card, /data-message-action="edit"/);
    assert.match(card, /data-message-action="delete"/);
});

test('opening the song mention picker does not focus and zoom the search field', () => {
    let composerClick;
    let focusCalls = 0;
    const panel = { hidden: true };
    const search = {
        value: 'old query',
        focus() {
            focusCalls++;
        }
    };
    const results = { hidden: false, innerHTML: 'old results' };
    const toggle = { setAttribute() {} };
    const composer = {
        addEventListener(type, handler) {
            if (type === 'click') composerClick = handler;
        }
    };
    const elements = {
        modAdminMsgComposer: composer,
        modSongMentionResults: results,
        modSongMentionToggle: toggle,
        modSongMentionPanel: panel,
        modSongMentionSearch: search
    };
    const actionContext = vm.createContext({
        document: {
            addEventListener() {},
            getElementById(id) {
                return elements[id] || null;
            }
        },
        window: {},
        console
    });
    vm.runInContext(source, actionContext);
    vm.runInContext('setupModernNotifComposer()', actionContext);

    composerClick({
        target: {
            closest(selector) {
                return selector === '#modSongMentionToggle' ? toggle : null;
            }
        }
    });

    assert.equal(panel.hidden, false);
    assert.equal(search.value, '');
    assert.equal(results.hidden, true);
    assert.equal(results.innerHTML, '');
    assert.equal(focusCalls, 0);
});

test('mobile browser zoom is blocked while fullscreen image pinch zoom remains available', () => {
    assert.match(indexSource, /maximum-scale=1, user-scalable=no/);
    assert.match(styleSource, /html,\s*body\s*\{\s*touch-action:\s*pan-x pan-y;\s*\}/);
    assert.match(styleSource, /input:not\(\[type="button"\]\)[\s\S]*?textarea\s*\{\s*font-size: 16px !important;/);
    assert.match(styleSource, /\.fullscreen-img-container\s*\{[^}]*touch-action:\s*none/s);

    const pinchHandlerStart = appSource.indexOf('function initPinchToZoom()');
    const pinchHandlerEnd = appSource.indexOf('function scheduleSplashHide()', pinchHandlerStart);
    const pinchHandler = appSource.slice(pinchHandlerStart, pinchHandlerEnd);
    assert.match(pinchHandler, /if \(e\.touches\.length === 2\)[\s\S]*?e\.preventDefault\(\)[\s\S]*?scale = Math\.min/);
});

test('search inputs use a neutral focus outline instead of the blue accent', () => {
    assert.match(
        styleSource,
        /#homeSearchInput:focus-visible,\s*#homeSearchScope:focus-visible,\s*#searchInput:focus-visible\s*\{\s*outline-color:\s*var\(--border\);/
    );
});

test('editing a notification updates its existing Firestore document', async () => {
    const calls = [];
    const elements = {
        modAdminMsgInput: { value: 'Updated notice', scrollHeight: 56, style: {}, focus() {} },
        modAdminMsgCount: { textContent: '' },
        modAdminMsgSubmit: { disabled: false, setAttribute() {}, title: '' },
        modAdminMsgComposer: { classList: { remove() {} } },
        modAdminMsgComposerLabel: { textContent: '' },
        modAdminMsgSubmitLabel: { textContent: '' },
        modAdminMsgSubmitIcon: { className: '' },
        modCancelMessageEdit: { hidden: false }
    };
    const actionContext = vm.createContext({
        document: {
            addEventListener() {},
            getElementById(id) {
                return elements[id] || null;
            }
        },
        window: {},
        console,
        isAdmin: true,
        currentUser: { displayName: 'Admin' },
        firebase: { firestore: { FieldValue: {
            serverTimestamp: () => 'server-time',
            delete: () => 'delete-field'
        } } },
        db: {
            collection(name) {
                return {
                    doc(id) {
                        return {
                            update(data) {
                                calls.push({ name, id, data });
                                return Promise.resolve();
                            }
                        };
                    }
                };
            }
        },
        showToast(message) {
            calls.push({ toast: message });
        }
    });
    vm.runInContext(source, actionContext);
    vm.runInContext('editingModernMessageId = "notice-1"; sendModernAdminMessage();', actionContext);

    await new Promise(resolve => setImmediate(resolve));

    assert.equal(calls[0].name, 'messages');
    assert.equal(calls[0].id, 'notice-1');
    assert.equal(calls[0].data.text, 'Updated notice');
    assert.equal(calls[0].data.editedAt, 'server-time');
    assert.equal(calls[1].toast, 'បានកែសារជូនដំណឹងរួចរាល់');
    assert.equal(elements.modAdminMsgInput.value, '');
    assert.equal(elements.modAdminMsgSubmit.disabled, false);
});

test('new notification saves the selected song and its update status', async () => {
    const calls = [];
    const elements = {
        modAdminMsgInput: { value: 'Song fixed', scrollHeight: 56, style: {} },
        modAdminMsgCount: { textContent: '' },
        modAdminMsgSubmit: { disabled: false, setAttribute() {}, title: '' },
        modAdminMsgComposer: { classList: { remove() {} } },
        modAdminMsgComposerLabel: { textContent: '' },
        modAdminMsgSubmitLabel: { textContent: '' },
        modAdminMsgSubmitIcon: { className: '' },
        modCancelMessageEdit: { hidden: true },
        modSongStatusSelect: { value: 'pending' }
    };
    const actionContext = vm.createContext({
        document: {
            addEventListener() {},
            getElementById(id) {
                return elements[id] || null;
            }
        },
        window: {},
        console,
        isAdmin: true,
        currentUser: { displayName: 'Admin' },
        firebase: { firestore: { FieldValue: { serverTimestamp: () => 'server-time' } } },
        db: {
            collection(name) {
                return {
                    add(data) {
                        calls.push({ name, data });
                        return Promise.resolve();
                    }
                };
            }
        },
        showToast(message) {
            calls.push({ toast: message });
        }
    });
    vm.runInContext(source, actionContext);
    vm.runInContext(
        'pendingModernSongMention = { id: "song-7", title: "បទចម្រៀងថ្មី" }; sendModernAdminMessage();',
        actionContext
    );

    await new Promise(resolve => setImmediate(resolve));

    assert.equal(calls[0].name, 'messages');
    assert.equal(calls[0].data.text, 'Song fixed');
    assert.equal(calls[0].data.songId, 'song-7');
    assert.equal(calls[0].data.songTitle, 'បទចម្រៀងថ្មី');
    assert.equal(calls[0].data.songStatus, 'pending');
});

test('notification composer grows to its limit as text is entered', () => {
    const messageInput = {
        value: 'A long notification',
        scrollHeight: 220,
        style: {}
    };
    const counter = { textContent: '' };
    const actionContext = vm.createContext({
        document: {
            addEventListener() {},
            getElementById(id) {
                return id === 'modAdminMsgInput' ? messageInput : counter;
            }
        },
        window: {},
        console
    });
    vm.runInContext(source, actionContext);

    vm.runInContext('updateModernNotifCharacterCount()', actionContext);

    assert.equal(messageInput.style.height, '160px');
    assert.equal(messageInput.style.overflowY, 'auto');
    assert.equal(counter.textContent, '19/1000');
});

test('selecting a song expands the mobile composer and removing it restores the default layout', () => {
    const classes = new Set();
    const chatInput = {
        classList: {
            toggle(name, enabled) {
                if (enabled) classes.add(name);
                else classes.delete(name);
            }
        }
    };
    const elements = {
        modAdminMsgChatInput: chatInput,
        modSongMentionPanel: { hidden: false },
        modSongMentionToggle: { setAttribute() {} },
        modSongMentionSearch: { value: 'song' },
        modSongMentionResults: { hidden: false, innerHTML: 'results' },
        modSongMentionSelection: { hidden: true },
        modSongMentionTitle: { textContent: '' },
        modSongMentionStatus: { hidden: true },
        modSongStatusSelect: { value: 'pending' }
    };
    const actionContext = vm.createContext({
        document: {
            addEventListener() {},
            getElementById(id) {
                return elements[id] || null;
            }
        },
        window: {},
        console
    });
    vm.runInContext(source, actionContext);

    vm.runInContext('setModernSongMention({ id: "song-1", title: "New song" });', actionContext);
    assert.equal(classes.has('has-song-mention'), true);
    assert.equal(elements.modSongMentionSelection.hidden, false);

    vm.runInContext('setModernSongMention(null);', actionContext);
    assert.equal(classes.has('has-song-mention'), false);
    assert.equal(elements.modSongMentionSelection.hidden, true);
    assert.equal(elements.modSongStatusSelect.value, 'updated');
    assert.match(styleSource, /\.modern-notif-chat-input\.has-song-mention\s*\{[^}]*display:\s*grid;/);
    assert.match(styleSource, /\.modern-notif-chat-input\.has-song-mention\s+\.modern-notif-mention-tools\s*\{[^}]*grid-column:\s*1\s*\/\s*-1;/);
});

test('deleting a notification requires confirmation before removing it', async () => {
    const calls = [];
    let confirmAction;
    const actionContext = vm.createContext({
        document: { addEventListener() {} },
        window: {},
        console,
        isAdmin: true,
        db: {
            collection(name) {
                return {
                    doc(id) {
                        return {
                            delete() {
                                calls.push({ name, id });
                                return Promise.resolve();
                            }
                        };
                    }
                };
            }
        },
        showCustomConfirm(title, message, callback) {
            calls.push({ title, message });
            confirmAction = callback;
        },
        showToast(message) {
            calls.push({ toast: message });
        }
    });
    vm.runInContext(source, actionContext);

    vm.runInContext('deleteModernAdminMessage("notice-3")', actionContext);
    assert.equal(calls.length, 1);
    assert.equal(typeof confirmAction, 'function');

    confirmAction();
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(calls[1].name, 'messages');
    assert.equal(calls[1].id, 'notice-3');
    assert.equal(calls[2].toast, 'បានលុបព័ត៌មានរួចរាល់');
});
