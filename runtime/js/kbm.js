// h5 browser layer: a USB keyboard and mouse (on the PC test build: scripted ones). The platform's events
// (__h5.kbmPoll) become state that the runtime's controls (js/overlay.js) and the app read, and, unless the app
// maps keys itself (J.kbm.dispatchRaw = false), key events for the page.
//
// What the platform sends, once per frame: null, or a flat array of triplets [type, a, b, ...]:
//   1 key down (a: USB HID usage id)      2 key up (a)
//   3 mouse moved (a: dx, b: dy, counts)  4 mouse button (a: 0 left, 1 right, 2 middle, 3 back, 4 forward; b: 1 down, 0 up)
//   5 wheel (a: notches, positive scrolls down, as the page's deltaY)
//   6 devices (a: keyboard connected, b: mouse connected)
(function (H5) {
'use strict';
const G = globalThis;
const J = H5.js;

// ---------------------------------------------------------------- USB HID usage id -> the page's key names
const HID = new Map();
const add = (usage, key, code, keyCode, location = 0) => HID.set(usage, { key, code, keyCode, location });
for (let i = 0; i < 26; i++) { const c = String.fromCharCode(97 + i); add(0x04 + i, c, 'Key' + c.toUpperCase(), 65 + i); }
for (let i = 1; i <= 9; i++) add(0x1d + i, String(i), 'Digit' + i, 48 + i);
add(0x27, '0', 'Digit0', 48);
add(0x28, 'Enter', 'Enter', 13); add(0x29, 'Escape', 'Escape', 27); add(0x2a, 'Backspace', 'Backspace', 8);
add(0x2b, 'Tab', 'Tab', 9); add(0x2c, ' ', 'Space', 32);
add(0x2d, '-', 'Minus', 189); add(0x2e, '=', 'Equal', 187); add(0x2f, '[', 'BracketLeft', 219); add(0x30, ']', 'BracketRight', 221);
add(0x31, '\\', 'Backslash', 220); add(0x33, ';', 'Semicolon', 186); add(0x34, '\'', 'Quote', 222); add(0x35, '`', 'Backquote', 192);
add(0x36, ',', 'Comma', 188); add(0x37, '.', 'Period', 190); add(0x38, '/', 'Slash', 191); add(0x39, 'CapsLock', 'CapsLock', 20);
for (let i = 1; i <= 12; i++) add(0x39 + i, 'F' + i, 'F' + i, 111 + i);
add(0x46, 'PrintScreen', 'PrintScreen', 44); add(0x47, 'ScrollLock', 'ScrollLock', 145); add(0x48, 'Pause', 'Pause', 19);
add(0x49, 'Insert', 'Insert', 45); add(0x4a, 'Home', 'Home', 36); add(0x4b, 'PageUp', 'PageUp', 33);
add(0x4c, 'Delete', 'Delete', 46); add(0x4d, 'End', 'End', 35); add(0x4e, 'PageDown', 'PageDown', 34);
add(0x4f, 'ArrowRight', 'ArrowRight', 39); add(0x50, 'ArrowLeft', 'ArrowLeft', 37);
add(0x51, 'ArrowDown', 'ArrowDown', 40); add(0x52, 'ArrowUp', 'ArrowUp', 38);
add(0x53, 'NumLock', 'NumLock', 144); add(0x54, '/', 'NumpadDivide', 111, 3); add(0x55, '*', 'NumpadMultiply', 106, 3);
add(0x56, '-', 'NumpadSubtract', 109, 3); add(0x57, '+', 'NumpadAdd', 107, 3); add(0x58, 'Enter', 'NumpadEnter', 13, 3);
for (let i = 1; i <= 9; i++) add(0x58 + i, String(i), 'Numpad' + i, 96 + i, 3);
add(0x62, '0', 'Numpad0', 96, 3); add(0x63, '.', 'NumpadDecimal', 110, 3); add(0x65, 'ContextMenu', 'ContextMenu', 93);
// modifiers: usage 0xE0..0xE7, which is also the bit order of the platform's modifier mask
add(0xe0, 'Control', 'ControlLeft', 17, 1); add(0xe1, 'Shift', 'ShiftLeft', 16, 1); add(0xe2, 'Alt', 'AltLeft', 18, 1); add(0xe3, 'Meta', 'MetaLeft', 91, 1);
add(0xe4, 'Control', 'ControlRight', 17, 2); add(0xe5, 'Shift', 'ShiftRight', 16, 2); add(0xe6, 'Alt', 'AltRight', 18, 2); add(0xe7, 'Meta', 'MetaRight', 92, 2);
const USAGE = new Map();   // the page's key code -> its usage id
for (const [usage, info] of HID) USAGE.set(info.code, usage);

// ---------------------------------------------------------------- state
const MOUSE_BUTTONS = 5;
const K = J.kbm = {
    keyboard: false,        // a keyboard is connected
    mouseDevice: false,     // a mouse is connected
    down: new Set(),        // page key codes held ('KeyZ', 'ArrowUp', 'ShiftLeft'...)
    frameEvents: [],        // this frame's key events: {down, code, key, keyCode, location}
    mouse: { dx: 0, dy: 0, wheel: 0, buttons: 0, pressed: 0, released: 0 },   // dx, dy, wheel: this frame's; the rest bit masks
    sensitivity: 1,         // the app's setting: a count of the mouse is this many pixels
    dispatchRaw: true,      // keys reach the page as they are (an app that maps keys itself turns this off)
    lastInputAt: 0,         // when anything last came from the keyboard or mouse (H5.now())
    blocked: false,         // a runtime screen has the keyboard: nothing new reaches the page, nothing is typed
    claim: null,            // (code) => true: a key the app uses itself while it does (the page does not get it)
    reserved: new Set(['F1', 'F2', 'F3']),   // the runtime's own hot keys (quick menu, settings, debug): never the page's
    typeDirect: true,       // a focused text field is typed into from the keyboard (else the system keyboard opens)
    caps: false,            // caps lock, as toggled here
    isDown: code => K.down.has(code),
    pressedNow: code => K.frameEvents.some(e => e.down && e.code === code),
    releasedNow: code => K.frameEvents.some(e => !e.down && e.code === code),
    // a key's short name for screens ('ArrowLeft' -> 'Left')
    label(code) {
        if (!code) return '';
        let m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
        m = /^Digit(\d)$/.exec(code); if (m) return m[1];
        m = /^Numpad(.+)$/.exec(code); if (m) return 'Num ' + m[1].replace('Divide', '/').replace('Multiply', '*').replace('Subtract', '-').replace('Add', '+').replace('Decimal', '.');
        m = /^(Shift|Control|Alt|Meta)(Left|Right)$/.exec(code); if (m) return (m[2] === 'Left' ? 'L-' : 'R-') + (m[1] === 'Control' ? 'Ctrl' : m[1]);
        m = /^Mouse(\d)$/.exec(code); if (m) return ['Left click', 'Right click', 'Middle click', 'Mouse back', 'Mouse forward'][+m[1]] || 'Mouse ' + m[1];
        const names = { ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc', Backquote: '`', Minus: '-', Equal: '=',
            BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/', Backspace: 'Backspace',
            PageUp: 'Page Up', PageDown: 'Page Down', CapsLock: 'Caps Lock' };
        return names[code] || code;
    },
};
const mods = () => ({
    shiftKey: K.down.has('ShiftLeft') || K.down.has('ShiftRight'), ctrlKey: K.down.has('ControlLeft') || K.down.has('ControlRight'),
    altKey: K.down.has('AltLeft') || K.down.has('AltRight'), metaKey: K.down.has('MetaLeft') || K.down.has('MetaRight'),
});
K.keyInfo = function (usage) { return HID.get(usage) || null; };
K.keyOf = ev => keyOf(ev);   // (declared below) the page's `key` for an event: what a screen's text field inserts

// what a key says with shift held (a US layout): the page's `key` for Shift+1 is '!'
const SHIFTED = { '1': '!', '2': '@', '3': '#', '4': '$', '5': '%', '6': '^', '7': '&', '8': '*', '9': '(', '0': ')', '-': '_', '=': '+',
    '[': '{', ']': '}', '\\': '|', ';': ':', '\'': '"', '`': '~', ',': '<', '.': '>', '/': '?' };
// the `key` for an event: letters follow shift and caps lock, symbols shift; the numpad keys keep their own
function keyOf(ev)
{
    const shift = K.down.has('ShiftLeft') || K.down.has('ShiftRight');
    if (/^Key[A-Z]$/.test(ev.code)) return shift !== K.caps ? ev.key.toUpperCase() : ev.key;
    if (shift && ev.location !== 3 && SHIFTED[ev.key]) return SHIFTED[ev.key];
    return ev.key;
}

// ---------------------------------------------------------------- typing into the focused field
// What a desktop browser does with a key while a text field has the focus (the page's keydown has come first and
// did not cancel it): insert, delete, move the caret. It ends as the system keyboard's answer does (js/input.js):
// an `input` event for each edit, `change` and Enter's keyup at the end.
const repeat = { ev: null, at: 0 };
function activeField()
{
    const el = J.document && J.document._active;
    return el && J.TextControl && el instanceof J.TextControl && !el.disabled && !el.readOnly ? el : null;
}
function edit(el, from, to, text, inputType)
{
    const before = el.value;
    const max = el.maxLength > 0 ? el.maxLength : Infinity;
    if (text.length > Math.max(0, max - (before.length - (to - from)))) text = text.slice(0, Math.max(0, max - (before.length - (to - from))));
    if (!text && from === to) return;
    el.setRangeText(text, from, to);
    J.fire(el, new G.InputEvent('input', { bubbles: true, inputType, data: text || null }));
}
// (returns true when the key was a text edit)
function typeKey(ev, el)
{
    const m = mods();
    const lo = Math.min(el.selectionStart, el.selectionEnd), hi = Math.max(el.selectionStart, el.selectionEnd);
    const len = el.value.length;
    const caret = at => { el.selectionStart = el.selectionEnd = Math.max(0, Math.min(len, at)); };
    const code = ev.code, key = keyOf(ev);
    if (m.ctrlKey || m.metaKey) {
        if (code === 'KeyA') { el.select(); return true; }
        return false;   // (no clipboard here)
    }
    if (code === 'Backspace') { if (lo !== hi) edit(el, lo, hi, '', 'deleteContentBackward'); else if (lo > 0) edit(el, lo - 1, lo, '', 'deleteContentBackward'); return true; }
    if (code === 'Delete') { if (lo !== hi) edit(el, lo, hi, '', 'deleteContentForward'); else if (lo < len) edit(el, lo, lo + 1, '', 'deleteContentForward'); return true; }
    if (code === 'ArrowLeft') { caret(lo !== hi ? lo : lo - 1); return true; }
    if (code === 'ArrowRight') { caret(lo !== hi ? hi : hi + 1); return true; }
    if (code === 'Home') { caret(0); return true; }
    if (code === 'End') { caret(len); return true; }
    if (key.length === 1 && !m.altKey) {   // a character (the numpad's included)
        edit(el, lo, hi, key, 'insertText');
        return true;
    }
    return false;
}
function afterKeyDown(ev, notCancelled, isRepeat)
{
    const el = activeField();
    if (!el || !notCancelled) return;
    if (ev.code === 'Enter' || ev.code === 'NumpadEnter') {   // ends the field, as the system keyboard's OK does
        if (isRepeat) return;
        J.fire(el, new G.Event('change', { bubbles: true }));
        return;
    }
    if (ev.code === 'Escape') { if (!isRepeat) el.blur(); return; }
    if (typeKey(ev, el)) { repeat.ev = ev; repeat.at = H5.now() + (isRepeat ? 35 : 450); }
}

// keys sent to the page and not yet released: every one gets its keyup, even if the menu opened in between
const sent = new Map();   // code -> info
function dispatch(ev)
{
    if (ev.down) {
        if (J.pausePage || K.blocked || sent.has(ev.code)) return;
        sent.set(ev.code, ev);
    } else if (!sent.delete(ev.code)) {
        return;
    }
    const ok = J.key(ev.down ? 'keydown' : 'keyup', keyOf(ev), ev.code, ev.keyCode, Object.assign({ location: ev.location }, mods()));
    if (ev.down) { if (K.typeDirect) afterKeyDown(ev, ok, false); }
    else {
        if (repeat.ev && repeat.ev.code === ev.code) repeat.ev = null;
        if ((ev.code === 'Enter' || ev.code === 'NumpadEnter') && K.typeDirect) { const el = activeField(); if (el) el.blur(); }
    }
}
// let go of every key (a device went, the app took the keys over)
K.releaseAll = function () {
    for (const code of Array.from(K.down)) handle(2, USAGE.get(code), 0);
};

function handle(type, a, b)
{
    const m = K.mouse;
    switch (type) {
    case 1: case 2: {
        const info = HID.get(a);
        if (!info) return;
        const down = type === 1;
        if (down === K.down.has(info.code)) return;
        if (down) K.down.add(info.code); else K.down.delete(info.code);
        const ev = { down, code: info.code, key: info.key, keyCode: info.keyCode, location: info.location };
        K.frameEvents.push(ev);
        K.lastInputAt = H5.now();
        if (down && info.code === 'CapsLock') K.caps = !K.caps;
        // (a key's release always goes on to a page that has its press: dispatch() knows)
        const claimed = down && ((K.claim && K.claim(ev.code)) || K.reserved.has(ev.code));
        if (K.dispatchRaw && !claimed) dispatch(ev);
        break;
    }
    case 3:
        m.dx += a; m.dy += b;
        if (a || b) K.lastInputAt = H5.now();
        break;
    case 4: {
        if (a < 0 || a >= MOUSE_BUTTONS) return;
        const bit = 1 << a;
        if (b) { if (!(m.buttons & bit)) { m.buttons |= bit; m.pressed |= bit; } }
        else if (m.buttons & bit) { m.buttons &= ~bit; m.released |= bit; }
        K.lastInputAt = H5.now();
        break;
    }
    case 5:
        m.wheel += a;
        K.lastInputAt = H5.now();
        break;
    case 6: {
        const kb = !!a, mouse = !!b;
        if (kb !== K.keyboard) { K.keyboard = kb; H5.log(1, 'input: keyboard ' + (kb ? 'connected' : 'disconnected')); }
        if (mouse !== K.mouseDevice) { K.mouseDevice = mouse; H5.log(1, 'input: mouse ' + (mouse ? 'connected' : 'disconnected')); }
        if (!kb) K.releaseAll();   // a keyboard that goes lets go of its keys
        if (!mouse) for (let i = 0; i < MOUSE_BUTTONS; i++) if (m.buttons & (1 << i)) handle(4, i, 0);
        break;
    }
    }
}
K._handle = handle;   // (tests)

// ---------------------------------------------------------------- each frame, before everything else that reads it
J.beforeFrame.push(() => {
    K.frameEvents.length = 0;
    const m = K.mouse;
    m.dx = m.dy = m.wheel = 0;
    m.pressed = m.released = 0;
    const list = H5.kbmPoll ? H5.kbmPoll() : null;
    if (list) for (let i = 0; i + 2 < list.length; i += 3) handle(list[i], list[i + 1], list[i + 2]);
    // keys sent to the page while it was paused keep their keyup coming even when dispatching is off
    if (!K.dispatchRaw) for (const [code, ev] of Array.from(sent)) if (!K.down.has(code)) dispatch(Object.assign({}, ev, { down: false }));
    // a held key in a text field repeats
    if (repeat.ev) {
        const now = H5.now(), el = activeField();
        if (!K.down.has(repeat.ev.code) || !el || K.blocked) repeat.ev = null;
        else if (now >= repeat.at) afterKeyDown(repeat.ev, true, true);
    }
});

})(globalThis.__h5);
