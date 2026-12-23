// Happy Wheels on h5: the port's settings (<data>/hw-settings.json), shared by the launcher, the settings screen,
// the controls and the debug tools. (The runtime's own pointer and frame counter settings stay in
// runtime-settings.json, edited through J.ui.settings: the settings screen shows both.)
//
// HW_PREFS.get('video.renderScale'), .set(path, value), .onChange(fn(path, value)); every value is checked
// against the schema below when it is read from the file, so a hand-edited or older file cannot break a start.
(function (H5) {
'use strict';
const G = globalThis;
const J = H5.js;
const ui = J.ui;
const K = J.kbm;
const PATH = H5.paths.data + '/hw-settings.json';

// ---------------------------------------------------------------- the actions of the game, and what they are bound to
// `key` is the key the game itself listens to for it (the site's build has keyboard controls only).
const ACTIONS = [
    { id: 'gas', label: 'Accelerate', key: 'up' },
    { id: 'brake', label: 'Brake / reverse', key: 'down' },
    { id: 'leanBack', label: 'Lean back', key: 'left' },
    { id: 'leanFwd', label: 'Lean forward', key: 'right' },
    { id: 'action1', label: 'Action 1', key: 'space' },
    { id: 'action2', label: 'Action 2', key: 'shift' },
    { id: 'action3', label: 'Action 3', key: 'ctrl' },
    { id: 'eject', label: 'Eject', key: 'z' },
    { id: 'camera', label: 'Camera', key: 'c' },
    { id: 'pause', label: 'Pause menu', key: 'tab' },
];
// A bind is one input as text. Controller: a button (CROSS CIRCLE SQUARE TRIANGLE L1 R1 L2 R2 TOUCH OPTIONS L3 R3
// UP DOWN LEFT RIGHT) or a stick pushed to one side (LSL LSR LSU LSD RSL RSR RSU RSD). Keyboard and mouse: a page
// key code ('KeyW', 'Space', 'ShiftLeft') or a mouse button ('Mouse0' left, 'Mouse1' right, 'Mouse2' middle,
// 'Mouse3' back, 'Mouse4' forward).
const PAD_BINDS = {
    gas: ['R2', 'UP'], brake: ['L2', 'DOWN'], leanBack: ['LEFT', 'LSL'], leanFwd: ['RIGHT', 'LSR'],
    action1: ['CROSS'], action2: ['L1'], action3: ['R1'], eject: ['CIRCLE'], camera: ['TOUCH'], pause: ['OPTIONS'],
};
const KBM_BINDS = {
    gas: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], leanBack: ['ArrowLeft', 'KeyA'], leanFwd: ['ArrowRight', 'KeyD'],
    action1: ['Space'], action2: ['ShiftLeft', 'ShiftRight'], action3: ['ControlLeft', 'ControlRight'], eject: ['KeyZ'],
    camera: ['KeyC'], pause: ['Tab', 'Escape'],
};
const PAD_TOKENS = ['CROSS', 'CIRCLE', 'SQUARE', 'TRIANGLE', 'L1', 'R1', 'L2', 'R2', 'TOUCH', 'OPTIONS', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT',
    'LSL', 'LSR', 'LSU', 'LSD', 'RSL', 'RSR', 'RSU', 'RSD'];
const PAD_LABELS = { CROSS: 'Cross', CIRCLE: 'Circle', SQUARE: 'Square', TRIANGLE: 'Triangle', L1: 'L1', R1: 'R1', L2: 'L2', R2: 'R2',
    TOUCH: 'Touch pad', OPTIONS: 'Options', L3: 'L3', R3: 'R3', UP: 'D-pad up', DOWN: 'D-pad down', LEFT: 'D-pad left', RIGHT: 'D-pad right',
    LSL: 'Left stick left', LSR: 'Left stick right', LSU: 'Left stick up', LSD: 'Left stick down', RSL: 'Right stick left', RSR: 'Right stick right', RSU: 'Right stick up', RSD: 'Right stick down' };
const PAD_BUTTON_INDEX = { CROSS: 0, CIRCLE: 1, SQUARE: 2, TRIANGLE: 3, L1: 4, R1: 5, L2: 6, R2: 7, TOUCH: 8, OPTIONS: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const RENDER_SCALES = [1, 1.25, 1.5, 2];
const LIGHTBARS = { default: null, yellow: [255, 201, 40], red: [255, 50, 50], blue: [50, 120, 255], green: [60, 220, 90], purple: [170, 90, 255], white: [255, 255, 255] };
const LAUNCHER_MODES = ['menu', 'intro', 'off'];

const DEFAULTS = {
    video: { renderScale: 1 },
    launcher: { mode: 'menu' },     // 'menu': the animation, then the menu; 'intro': the animation, then the game; 'off'
    input: { pad: true, kbm: true },   // which devices play the game: both at once, or one (never none)
    controller: { leanThreshold: 0.45, triggerThreshold: 0.35, lightbar: 'default' },
    keyboard: { mouseSensitivity: 1, typeDirect: true },
    binds: { pad: PAD_BINDS, kbm: KBM_BINDS },
    account: { username: '', password: '', savePassword: false, autofill: true },
    audio: { volume: 0.7, menuSounds: true, startupSound: true, soundSet: 'keys' },   // the port's own sounds (app/sfx.js), not the game's
    debug: { inputViewer: false, frameGraph: false, resolutionInfo: false, logInput: false },
};
const clone = v => JSON.parse(JSON.stringify(v));
const num = (v, lo, hi, d) => typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
const bool = (v, d) => typeof v === 'boolean' ? v : d;

// what a file's content makes of the schema: every field a valid one, whatever the file held
function clean(src)
{
    const s = src && typeof src === 'object' ? src : {};
    const d = clone(DEFAULTS);
    const out = {
        video: { renderScale: RENDER_SCALES.includes(s.video && s.video.renderScale) ? s.video.renderScale : d.video.renderScale },
        launcher: { mode: LAUNCHER_MODES.includes(s.launcher && s.launcher.mode) ? s.launcher.mode : d.launcher.mode },
        input: (() => {
            const i = s.input || {}, pad = bool(i.pad, true), kbm = bool(i.kbm, true);
            return pad || kbm ? { pad, kbm } : { pad: true, kbm: true };   // (neither is not a choice: the player would have no way in)
        })(),
        controller: {
            leanThreshold: num(s.controller && s.controller.leanThreshold, 0.2, 0.9, d.controller.leanThreshold),
            triggerThreshold: num(s.controller && s.controller.triggerThreshold, 0.1, 0.9, d.controller.triggerThreshold),
            lightbar: s.controller && Object.prototype.hasOwnProperty.call(LIGHTBARS, s.controller.lightbar) ? s.controller.lightbar : d.controller.lightbar,
        },
        keyboard: {
            mouseSensitivity: num(s.keyboard && s.keyboard.mouseSensitivity, 0.25, 4, d.keyboard.mouseSensitivity),
            typeDirect: bool(s.keyboard && s.keyboard.typeDirect, d.keyboard.typeDirect),
        },
        binds: { pad: {}, kbm: {} },
        account: {
            username: typeof (s.account && s.account.username) === 'string' ? s.account.username.slice(0, 64) : '',
            password: '',
            savePassword: bool(s.account && s.account.savePassword, false),
            autofill: bool(s.account && s.account.autofill, true),
        },
        audio: {
            volume: num(s.audio && s.audio.volume, 0, 1, d.audio.volume),
            menuSounds: bool(s.audio && s.audio.menuSounds, d.audio.menuSounds),
            startupSound: bool(s.audio && s.audio.startupSound, d.audio.startupSound),
            soundSet: typeof (s.audio && s.audio.soundSet) === 'string' && /^[a-z0-9-]{1,24}$/.test(s.audio.soundSet) ? s.audio.soundSet : d.audio.soundSet,
        },
        debug: {},
    };
    if (out.account.savePassword && typeof s.account.password === 'string') out.account.password = s.account.password.slice(0, 128);
    for (const k of Object.keys(d.debug)) out.debug[k] = bool(s.debug && s.debug[k], d.debug[k]);
    // the binds: an action missing from the file (or with nothing valid in it) has its default; one saved empty stays empty
    for (const [device, valid] of [['pad', t => PAD_TOKENS.includes(t)], ['kbm', t => /^(Key[A-Z]|Digit\d|F\d{1,2}|Numpad\w+|Arrow\w+|Mouse[0-4]|[A-Z][A-Za-z]+)$/.test(t)]]) {
        const saved = s.binds && s.binds[device] && typeof s.binds[device] === 'object' ? s.binds[device] : {};
        for (const a of ACTIONS) {
            const list = saved[a.id];
            out.binds[device][a.id] = Array.isArray(list)
                ? Array.from(new Set(list.filter(t => typeof t === 'string' && valid(t)))).slice(0, 2)
                : clone(DEFAULTS.binds[device][a.id]);
        }
    }
    return out;
}

let data;
try { data = clean(JSON.parse(H5.readText(PATH) || '{}')); } catch (e) { data = clean({}); }
let saveTimer = 0;
let sessionPassword = data.account.password;   // kept while the app runs, whether or not it is saved to the file
const listeners = [];

const S = G.HW_PREFS = {
    ACTIONS, PAD_TOKENS, PAD_LABELS, PAD_BUTTON_INDEX, RENDER_SCALES, LIGHTBARS, LAUNCHER_MODES, DEFAULTS,
    bootRenderScale: data.video.renderScale,   // what this run started with (the page reads it once; a change takes a restart)
    get data() { return data; },
    get(path) { return path.split('.').reduce((o, k) => o && o[k], data); },
    set(path, value) {
        const keys = path.split('.');
        const last = keys.pop();
        const holder = keys.reduce((o, k) => o && o[k], data);
        if (!holder || holder[last] === value) return;
        holder[last] = value;
        data = clean(data);   // (checked again: a value out of range is brought into it)
        S.save();
        for (const f of listeners) { try { f(path, S.get(path)); } catch (e) { J.reportError(e, 'settings listener'); } }
        apply(path);
    },
    onChange(fn) { listeners.push(fn); },
    // a bind list for an action: [tokens]
    binds(device, action) { return data.binds[device][action] || []; },
    // put `token` on `action` (slot 0 or 1), taking it off any other action that had it; returns the action it was taken from
    bind(device, action, slot, token) {
        let from = null;
        const binds = data.binds[device];
        for (const a of ACTIONS) {
            if (a.id === action) continue;
            const i = binds[a.id].indexOf(token);
            if (i >= 0) { binds[a.id].splice(i, 1); from = a; }
        }
        const list = binds[action];
        const had = list.indexOf(token);
        if (had >= 0 && had !== slot) list.splice(had, 1);
        list[Math.min(slot, list.length)] = token;
        S.save();
        for (const f of listeners) f('binds.' + device, binds);
        return from;
    },
    unbind(device, action, slot) {
        data.binds[device][action].splice(slot, 1);
        S.save();
        for (const f of listeners) f('binds.' + device, data.binds[device]);
    },
    // one action back to its default binds
    resetAction(device, action) {
        const binds = data.binds[device];
        const def = clone(DEFAULTS.binds[device][action]);
        for (const a of ACTIONS) if (a.id !== action) binds[a.id] = binds[a.id].filter(t => !def.includes(t));
        binds[action] = def;
        S.save();
        for (const f of listeners) f('binds.' + device, binds);
    },
    defaultOf(path) { return path.split('.').reduce((o, k) => o && o[k], DEFAULTS); },
    resetBinds(device) {
        data.binds[device] = clone(DEFAULTS.binds[device]);
        S.save();
        for (const f of listeners) f('binds.' + device, data.binds[device]);
    },
    resetAll() {
        const account = data.account;
        data = clean({ account });   // (a reset keeps who is signed in)
        S.save();
        for (const f of listeners) f('*', data);
        apply('*');
    },
    save() {
        // a moment later, once: a slider dragged saves when it stops
        if (saveTimer) return;
        saveTimer = G.setTimeout(() => { saveTimer = 0; S.saveNow(); }, 400);
    },
    saveNow() {
        if (saveTimer) { G.clearTimeout(saveTimer); saveTimer = 0; }
        const out = clone(data);
        if (!out.account.savePassword) out.account.password = '';   // (the password goes to the file only when asked to)
        try { H5.writeFile(PATH, JSON.stringify(out, null, 1)); } catch (e) { H5.log(3, 'settings: not saved: ' + e); }
    },
    getPassword: () => sessionPassword,
    setPassword(p) {
        sessionPassword = String(p || '').slice(0, 128);
        data.account.password = data.account.savePassword ? sessionPassword : '';
        S.save();
    },
    // the light bar as the controller takes it
    applyLightbar() {
        const c = LIGHTBARS[data.controller.lightbar];
        if (H5.padLight) H5.padLight(c ? c[0] : -1, c ? c[1] : 0, c ? c[2] : 0);
    },
};

// the values the runtime or the page read: set when they change
function apply(path)
{
    const all = path === '*';
    if (K && (all || path.startsWith('keyboard.'))) {
        K.sensitivity = data.keyboard.mouseSensitivity;
        K.typeDirect = data.keyboard.typeDirect;
    }
    if (all || path === 'controller.lightbar') S.applyLightbar();
    if (path === 'account.savePassword') data.account.password = data.account.savePassword ? sessionPassword : '';
}

J.renderScale = data.video.renderScale;
apply('*');
G.addEventListener('pagehide', () => S.saveNow());
H5.log(1, 'app: settings: render scale ' + data.video.renderScale + ', launcher ' + data.launcher.mode +
    (data.account.username ? ', account saved' : ''));

})(globalThis.__h5);
