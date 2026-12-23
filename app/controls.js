// Happy Wheels, online edition: the controls. The site's build of the game has no controller code (the Steam
// build's is cut out of it), only the keyboard. While the player drives, the controller, a USB keyboard and a mouse
// become the game's keys, through the bindings of the settings screen (app/settings.js: what each action is
// bound to, per device); everywhere else the runtime's D-pad selector, pointer and keyboard do the menus
// (js/overlay.js, js/kbm.js).
//
// "Drives": the game's play session (its build keeps these field names: inputAllowed, paused, frames,
// m_world, _character) is running: its frame count moves, it is not paused (the game's menu, Tab, pauses
// it), input is allowed (a finished level turns it off), and it is no replay (those play themselves).
(function (H5) {
'use strict';
const G = globalThis;
const J = H5.js;
const ui = J.ui;
const P = J.pad;
const K = J.kbm;
const S = G.HW_PREFS;
const raw = H5.padState;   // [connected, timestamp, buttons x17, axes x4, ...]

// ---------------------------------------------------------------- the session, caught as it starts
let session = null, lastFrames = -1, movedAt = 0;
Object.defineProperty(Object.prototype, 'inputAllowed', {
    configurable: true,
    get() { return undefined; },
    set(v) {
        Object.defineProperty(this, 'inputAllowed', { value: v, writable: true, enumerable: true, configurable: true });
        if (session !== this) {
            session = this;
            lastFrames = -1;
            H5.log(1, 'app: a ' + (isReplay(this) ? 'replay' : 'play') + ' session started');
        }
    },
});
const isReplay = s => 'replayProgressBar' in s || 'totalIterations' in s || 'mouseClickMap' in s;
function driving()
{
    const s = session;
    if (!s || s.inputAllowed !== true || s.paused !== false || isReplay(s)) return false;
    const now = H5.now();
    if (s.frames !== lastFrames) { lastFrames = s.frames; movedAt = now; }
    return now - movedAt < 300;
}
// the game's own menu is open over a level that can go on (the keyboard's pause key closes it)
const pausedSession = () => !!session && session.inputAllowed === true && session.paused === true && !isReplay(session);
let playing = false;
ui.pageMode = () => playing ? 'play' : null;

// ---------------------------------------------------------------- the keys the game listens to
const KEY = {
    up: ['ArrowUp', 'ArrowUp', 38], down: ['ArrowDown', 'ArrowDown', 40],
    left: ['ArrowLeft', 'ArrowLeft', 37], right: ['ArrowRight', 'ArrowRight', 39],
    space: [' ', 'Space', 32], shift: ['Shift', 'ShiftLeft', 16], ctrl: ['Control', 'ControlLeft', 17],
    z: ['z', 'KeyZ', 90], c: ['c', 'KeyC', 67], tab: ['Tab', 'Tab', 9],
};
// what the game would take from a keyboard as it is: while a level is driven these keys are the bindings' alone
const NATIVE = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'KeyZ', 'KeyC', 'Tab'];
const held = new Set();
function send(type, name)
{
    const [key, code, keyCode] = KEY[name];
    J.key(type, key, code, keyCode, { shiftKey: held.has('shift'), ctrlKey: held.has('ctrl'), location: name === 'shift' || name === 'ctrl' ? 1 : 0 });
}
function hold(name, on)
{
    if (on === held.has(name)) return;
    if (on) { held.add(name); send('keydown', name); }
    else { held.delete(name); send('keyup', name); }
}
// a press the game reacts to on its own (pause, camera): down now, up a moment later
const pulses = new Map();   // name -> when it goes up
function pulse(name, now)
{
    if (pulses.has(name)) return;
    if (H5.platform === 'host') H5.log(1, 'app: key ' + KEY[name][0] + (session ? ' (session paused=' + session.paused + ', frames ' + session.frames + ')' : ''));
    send('keydown', name);
    pulses.set(name, now + 90);
}

// ---------------------------------------------------------------- reading the bindings
const STICK = { LSL: [0, -1], LSR: [0, 1], LSU: [1, -1], LSD: [1, 1], RSL: [2, -1], RSR: [2, 1], RSU: [3, -1], RSD: [3, 1] };
const on = new Set();   // pad tokens that are on now (a trigger or a stick has a lower threshold to let go than to press: no flutter)
function padTokenOn(tok, hide, hideAxes, press)
{
    const cfg = S.data.controller;
    const bi = S.PAD_BUTTON_INDEX[tok];
    if (bi !== undefined) {
        if (bi === 6 || bi === 7) {   // a trigger: analog, with its own threshold
            const v = (press >> bi) & 1 ? 1 : (hide >> bi) & 1 ? 0 : raw[2 + bi];
            const t = cfg.triggerThreshold;
            return v > (on.has(tok) ? t * 0.7 : t);
        }
        return !!(((press | (~hide & padDown)) >> bi) & 1);
    }
    const st = STICK[tok];
    if (!st) return false;
    const v = (hideAxes >> st[0]) & 1 ? 0 : raw[19 + st[0]] * st[1];
    const t = cfg.leanThreshold;
    return v > (on.has(tok) ? t - 0.12 : t);
}
let padDown = 0;
const kbmTokenOn = tok => tok.startsWith('Mouse') ? !!(K.mouse.buttons & (1 << +tok.slice(5))) : K.isDown(tok);

const state = { actions: {}, device: 'pad' };   // (what the settings screen's input viewer shows)
const before = { pad: {}, kbm: {} };
let toldControls = false;
let lastKbmAt = 0;

J.beforeFrame.push(now => {
    for (const [name, at] of pulses) if (now >= at) { pulses.delete(name); send('keyup', name); }
    playing = driving();
    const menuOpen = ui.menuOpen();

    // the controller: its buttons as the page may see them
    padDown = 0;
    if (raw[0] > 0) for (let i = 0; i < 17; i++) if (raw[2 + i] > 0.5) padDown |= 1 << i;
    const hide = P.hideButtons, hideAxes = P.hideAxes, press = P.pressButtons;
    for (const tok of S.PAD_TOKENS) { if (padTokenOn(tok, hide, hideAxes, press)) on.add(tok); else on.delete(tok); }

    // which device the player is on: what was touched last
    if (K && K.lastInputAt > lastKbmAt) { lastKbmAt = K.lastInputAt; state.device = 'kbm'; }
    if (padDown & ~hide || (raw[0] > 0 && (Math.abs(raw[19]) > 0.6 || Math.abs(raw[20]) > 0.6))) state.device = 'pad';

    const drive = playing && !menuOpen;
    const usePad = S.get('input.pad'), useKbm = S.get('input.kbm');   // (the settings: both can be on; the menus work with either either way)
    const keysLive = (playing || pausedSession()) && !menuOpen;
    const res = {};
    for (const a of S.ACTIONS) {
        const padOn = usePad && S.binds('pad', a.id).some(t => on.has(t));
        const kbmOn = useKbm && !!K && S.binds('kbm', a.id).some(kbmTokenOn);
        const newPad = padOn && !before.pad[a.id], newKbm = kbmOn && !before.kbm[a.id];
        before.pad[a.id] = padOn;
        before.kbm[a.id] = kbmOn;
        res[a.id] = padOn || kbmOn;
        if (a.id === 'pause') {
            // (the site's build: Tab opens its menu, Esc does nothing): the controller's key always; the keyboard's while a level is on
            if (!menuOpen && (newPad || (newKbm && keysLive))) pulse('tab', now);
        } else if (a.id === 'camera') {
            if (drive && (newPad || newKbm)) pulse('c', now);
        } else {
            hold(a.key, drive && (padOn || kbmOn));
        }
    }
    state.actions = res;
    if (drive && !toldControls) {
        toldControls = true;
        if (ui.toast) ui.toast(hint(), 7000);
    }
});

// keys that are the bindings', not the page's, while a level is driven
function claimed(code)
{
    if (!playing && !pausedSession()) return false;
    const pause = S.binds('kbm', 'pause');
    if (pause.includes(code)) return true;
    if (!playing) return false;
    if (NATIVE.includes(code)) return true;
    return S.ACTIONS.some(a => S.binds('kbm', a.id).includes(code));
}
if (K) K.claim = claimed;

// ---------------------------------------------------------------- what the player is told
const label = (device, tok) => device === 'pad' ? (S.PAD_LABELS[tok] || tok) : K.label(tok);
const names = (device, id) => S.binds(device, id).map(t => label(device, t)).join('/') || 'unbound';
function hint(device)
{
    device = device || state.device;
    if (device === 'kbm') {
        return names('kbm', 'gas') + ' go · ' + names('kbm', 'brake') + ' brake · ' + names('kbm', 'leanBack') + ' / ' + names('kbm', 'leanFwd') + ' lean · ' +
            names('kbm', 'action1') + ' action · ' + names('kbm', 'eject') + ' eject · ' + names('kbm', 'pause') + ' pause · F1 quick menu · F2 settings';
    }
    return names('pad', 'gas') + ' go · ' + names('pad', 'brake') + ' brake · ' + 'D-pad / stick lean · ' + names('pad', 'action1') + ' action · ' +
        names('pad', 'action2') + ' / ' + names('pad', 'action3') + ' more actions · ' + names('pad', 'eject') + ' eject · ' + names('pad', 'pause') + ' menu';
}

G.HW_CONTROLS = { state, hint, label, names, get playing() { return playing; }, get session() { return session; } };

ui.menuItems.push({ label: 'Show the controls', action: () => { ui.closeMenu(); if (ui.toast) ui.toast(hint(), 7000); } });

})(globalThis.__h5);
