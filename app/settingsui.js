// Happy Wheels on h5: the settings screen (F2, or "Settings" in the quick menu, or the launcher's). Tabs: Video,
// Controller, Keyboard & Mouse (both with the key binder), Account, Interface, Debug, About.
//
// It is a screen of the runtime's (js/overlay.js `ui.openScreen`) and reads `ui.nav`: the controller, a keyboard and
// a mouse all work in it, whichever was touched last decides the hints at the bottom.
//   up / down: row            left / right: change, or the other of a button's two slots
//   accept: change / rebind / edit text           square or R: that row back to its default
//   L1 R1, Q E, Tab: tab      triangle or Delete: clear a bind slot            back: close
// The picture is one sprite, drawn again only when something it shows changed.
(function (H5) {
'use strict';
const G = globalThis;
const J = H5.js;
const ui = J.ui;
const K = J.kbm;
const S = G.HW_PREFS;
const raw = H5.padState;
const { font, ACCENT, fill, buttonIcon } = ui;

const TAB_W = 300, HEAD_H = 96, FOOT_H = 100, ROW_H = 62, PAD = 34;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const wrap = (v, n) => ((v % n) + n) % n;
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const PAD_BY_INDEX = S.PAD_TOKENS.slice(0, 16);   // button index -> token
const CAPTURE_MS = { pad: 6000, kbm: 10000 };
const snd = (name, o) => { const x = G.HW_SFX; if (x && x.enabled) x.play(name, o); };
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeBack = t => { const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const TAB_MS = 190, POP_MS = 300;

// ---------------------------------------------------------------- rows
const header = label => ({ type: 'header', label });
const info = (text, tone) => ({ type: 'info', text, tone });
const toggle = (label, path, help, after) => ({ type: 'toggle', label, path, help, get: () => S.get(path), set: v => { S.set(path, v); if (after) after(v); } });
const slider = (label, path, min, max, step, fmt, help) => ({ type: 'slider', label, path, min, max, step, fmt, help, get: () => S.get(path), set: v => S.set(path, v) });
const choice = (label, options, get, set, help, path) => ({ type: 'choice', label, options, get, set, help, path });
const action = (label, run, opts) => Object.assign({ type: 'action', label, run }, opts);
const text = (label, get, set, opts) => Object.assign({ type: 'text', label, get, set }, opts);
const bind = (device, a) => ({ type: 'bind', device, action: a.id, label: a.label,
    help: 'Accept to rebind the highlighted slot. Each action takes two inputs. ' + (device === 'pad' ? 'Triangle clears a slot, Square restores the default.' : 'Delete clears a slot, R restores the default.') });

const restartGame = () => { H5.log(1, 'settings: restart'); S.saveNow(); ui.saveSettings(); J.flushStorage && J.flushStorage(); H5.reload(); };
const pending = () => S.get('video.renderScale') !== S.bootRenderScale;
const onOff = v => v ? 'On' : 'Off';

function videoRows()
{
    const [sw, sh] = ui.screenSize();
    return [
        header('Resolution'),
        choice('Render scale', S.RENDER_SCALES.map(v => [v === 1 ? '1x  (native)' : v + 'x' + (v >= 2 ? '  (heavy)' : ''), v]),
            () => S.get('video.renderScale'), v => S.set('video.renderScale', v),
            'The game draws at this many times its normal size, then it is shrunk to the screen: sharper, at the price of speed. A restart applies it.', 'video.renderScale'),
        info(() => pending()
            ? 'Restart needed: running at ' + S.bootRenderScale + 'x, saved ' + S.get('video.renderScale') + 'x.'
            : 'Running at ' + S.bootRenderScale + 'x.  The console outputs ' + sw + ' x ' + sh + '.', () => pending() ? 'warn' : null),
        action('Restart the game to apply', restartGame, { confirm: true, hot: pending, help: 'Starts the game again with the saved render scale.' }),
        header('If it still looks soft'),
        info('Remote play re-encodes the picture: with Chiaki-NG, raise the stream bitrate and resolution there as well.'),
        info('A bigger render scale costs frame time: turn on the frame graph under Debug and watch it.'),
    ];
}

// which devices play the game: each on or off, both at once is fine, one always stays on
function deviceToggle(label, path, other, help)
{
    return { type: 'toggle', label, path, help, get: () => S.get(path), set: v => {
        if (!v && !S.get(other)) { ui.toast && ui.toast('One of them has to stay on', 2200); return; }
        S.set(path, v);
    } };
}
const inputRows = () => [
    header('Who plays the game'),
    deviceToggle('Use the controller', 'input.pad', 'input.kbm', 'Turn off to ignore the controller while playing. The menus still answer to it.'),
    deviceToggle('Use a keyboard and mouse', 'input.kbm', 'input.pad', 'Turn off to ignore the keyboard and mouse while playing. The menus still answer to them.'),
    info('Both can be on together: use whichever you pick up. One always stays on.', 'dim'),
];

function padRows()
{
    if (!G.HW_APP.online) return [header('Controller'), info('This is the Steam edition: the game\'s own controller settings (in the game) are used.'), choice('Light bar', Object.keys(S.LIGHTBARS).map(k => [cap(k), k]), () => S.get('controller.lightbar'), v => S.set('controller.lightbar', v), 'The colour of the controller\'s light.', 'controller.lightbar')];
    return [
        ...inputRows(),
        header('Buttons'),
        ...S.ACTIONS.map(a => bind('pad', a)),
        header('Feel'),
        slider('Lean stick threshold', 'controller.leanThreshold', 0.2, 0.9, 0.05, v => Math.round(v * 100) + '%', 'How far the left stick is pushed before it leans. Lower: quicker, but touchier.'),
        slider('Trigger threshold', 'controller.triggerThreshold', 0.1, 0.9, 0.05, v => Math.round(v * 100) + '%', 'How far L2 and R2 are pressed before they count. Lower: a lighter touch.'),
        choice('Light bar', Object.keys(S.LIGHTBARS).map(k => [cap(k), k]), () => S.get('controller.lightbar'), v => S.set('controller.lightbar', v), 'The colour of the controller\'s light.', 'controller.lightbar'),
        action('Reset the controller buttons', () => { S.resetBinds('pad'); ui.toast && ui.toast('Controller buttons reset', 1800); }, { confirm: true, help: 'Puts every button back to what it was at the start.' }),
    ];
}

function kbmRows()
{
    const online = G.HW_APP.online;
    return [
        ...inputRows(),
        header('Keys'),
        ...(online ? S.ACTIONS.map(a => bind('kbm', a)) : [info('This is the Steam edition: the game\'s own key settings are used.')]),
        header('Mouse and typing'),
        slider('Mouse speed', 'keyboard.mouseSensitivity', 0.25, 4, 0.05, v => 'x' + v.toFixed(2), 'How far the pointer moves for a move of the mouse, in the menus and on the game\'s own screens.'),
        toggle('Type into text fields', 'keyboard.typeDirect', 'On: a USB keyboard types straight into the game\'s fields. Off: the console\'s keyboard opens instead.'),
        info(() => 'USB keyboard: ' + (K && K.keyboard ? 'connected' : 'not found') + '.   USB mouse: ' + (K && K.mouseDevice ? 'connected' : 'not found') + '.'),
        info('Mouse support on the console is experimental, and is only in a build made with HW_KBM=1.', 'dim'),
        online ? action('Reset the keys', () => { S.resetBinds('kbm'); ui.toast && ui.toast('Keys reset', 1800); }, { confirm: true, help: 'Puts every key back to what it was at the start.' }) : null,
    ].filter(Boolean);
}

function accountRows()
{
    return [
        header('Happy Wheels sign-in'),
        info('Saved here, and typed into the game\'s login form for you. The game does the signing in itself.'),
        text('Username', () => S.get('account.username'), v => S.set('account.username', v.trim()), { max: 64, title: 'Username', help: 'Accept to type it.' }),
        text('Password', () => S.getPassword(), v => S.setPassword(v), { max: 128, mask: true, title: 'Password', help: 'Accept to type it. It is kept until the game closes.' }),
        toggle('Keep the password in the settings file', 'account.savePassword', 'Off: the password is asked again each start. On: it is stored on the console as plain text.',
            v => { if (v && ui.toast) ui.toast('The password is now stored on the console as plain text', 4000); }),
        info('Plain text: anyone who can read hw-settings.json can read it. Leave this off on a shared console.', 'warn'),
        toggle('Fill the login fields', 'account.autofill', 'The game\'s username and password fields are filled when they open, if they say what they are.'),
        action('Type the username into the game now', () => { screen.closeFor(); G.HW_ACCOUNT && G.HW_ACCOUNT.fillUsername(); }, { help: 'For a login form that was not filled by itself.' }),
        action('Type the password into the game now', () => { screen.closeFor(); G.HW_ACCOUNT && G.HW_ACCOUNT.fillPassword(); }),
        action('Forget the saved account', () => { S.set('account.username', ''); S.setPassword(''); ui.toast && ui.toast('Account forgotten', 1800); }, { confirm: true, danger: true }),
    ];
}

const PTR = (key, list) => ({ get: () => ui.settings[key], set: v => { ui.settings[key] = v; ui.saveSettings(); }, options: list.map((o, i) => [o[0], i]) });
function interfaceRows()
{
    const size = PTR('pointerSize', ui.POINTER_SIZES), speed = PTR('pointerSpeed', ui.POINTER_SPEEDS);
    return [
        header('Start'),
        choice('Launcher', [['Menu', 'menu'], ['Animation only', 'intro'], ['Off', 'off']], () => S.get('launcher.mode'), v => S.set('launcher.mode', v),
            'Menu: the start-up animation, then the menu. Animation only: straight into the game after it. Off: no launcher.', 'launcher.mode'),
        G.HW_LAUNCHER ? action('Play the start-up animation again', () => { screen.closeFor(true); G.HW_LAUNCHER.show({ intro: true, forceMenu: true }); }) : null,
        G.HW_SFX ? header('Sound') : null,
        G.HW_SFX ? { type: 'slider', label: 'Volume', path: 'audio.volume', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + '%', help: 'How loud the launcher and the menus are. The game\'s own sound is not changed.', get: () => S.get('audio.volume'), set: v => S.set('audio.volume', v) } : null,
        G.HW_SFX && G.HW_SFX.sets && G.HW_SFX.sets.length ? choice('Sound set', G.HW_SFX.sets, () => G.HW_SFX.setId, v => { S.set('audio.soundSet', v); G.HW_SFX.whenLoaded(() => { snd('move'); snd('tab', { delay: 0.16 }); snd('on', { delay: 0.34 }); }); },
            'Which sounds the menus make: Keys and switches (real key taps), Mechanical, Rubber, Organic, Minimal, or the ones the app makes itself.', 'audio.soundSet') : null,
        G.HW_SFX ? toggle('Menu sounds', 'audio.menuSounds', 'The small sounds of the menus: moving, choosing, going back.') : null,
        G.HW_SFX ? toggle('Start-up sound', 'audio.startupSound', 'The sound of the start-up animation.') : null,
        header('Pointer and selection'),
        choice('Pointer size', size.options, size.get, size.set, 'The size of the pointer the console draws.'),
        choice('Pointer speed', speed.options, speed.get, speed.set, 'How fast the touch pad and the sticks move it.'),
        { type: 'toggle', label: 'D-pad selector', get: () => ui.settings.selector, set: v => { ui.settings.selector = v; if (!v) ui.moveSelector(false); ui.saveSettings(); }, help: 'The yellow frame that moves from button to button with the D-pad.' },
        { type: 'toggle', label: 'Frame counter', get: () => ui.settings.frameCounter, set: v => { ui.settings.frameCounter = v; ui.saveSettings(); }, help: 'A small frames-per-second readout in the corner.' },
        header('Everything'),
        action('Reset all settings', () => {
            S.resetAll();
            Object.assign(ui.settings, { frameCounter: false, pointerSize: 1, pointerSpeed: 1, selector: true });
            ui.saveSettings();
            ui.toast && ui.toast('All settings reset (the saved account stays)', 2500);
        }, { confirm: true, danger: true, help: 'Every setting and button back to the start. The saved account is kept.' }),
    ].filter(Boolean);
}

function debugRows()
{
    return [
        header('On-screen readouts  (F3 turns them all on or off)'),
        toggle('Input viewer', 'debug.inputViewer', 'What the controller, the keyboard and the mouse are doing, live.'),
        toggle('Frame graph', 'debug.frameGraph', 'How long each of the last frames took.'),
        toggle('Resolution info', 'debug.resolutionInfo', 'The screen, the game\'s picture size, the render scale.'),
        header('Log'),
        toggle('Log input', 'debug.logInput', 'Writes each button and key pressed to the log (never what is typed into a text field).'),
        action('Write a state snapshot to the log', () => G.HW_DEBUG && G.HW_DEBUG.snapshot(), { help: 'Sizes, devices and settings (no password) in one go: send it along with a bug report.' }),
        header('Connection'),
        info(() => G.HW_NET ? (G.HW_NET.busy ? 'Testing...' : G.HW_NET.last ? G.HW_NET.describe(G.HW_NET.last) : 'Not tested yet.') : 'Not available.'),
        action('Test the connection to totaljerkface.com', () => { if (!G.HW_NET) return; ui.toast && ui.toast('Testing the connection...', 1500); G.HW_NET.test(r => { ui.toast && ui.toast(G.HW_NET.describe(r), 4500); }); }, { help: 'Asks the game\'s site for its version number: if that works, levels can load.' }),
        header('Tools'),
        G.HW_APP.online ? action('Delete the downloaded game files', () => { try { H5.remove(H5.paths.data + '/web'); ui.toast && ui.toast('Deleted. The game downloads again the next time it starts', 4500); } catch (e) { ui.toast && ui.toast('Could not delete: ' + e.message, 4500); } }, { confirm: true, help: 'Clears the game copy kept on this PS4 (not your settings or your sign-in). It is fetched again at the next start.' }) : null,
        action('Restart the game', restartGame, { confirm: true }),
    ].filter(Boolean);
}

function aboutRows()
{
    return [
        header('Happy Wheels on PS4'),
        info(() => (ui.version ? 'Game ' + ui.version + '.  ' : '') + 'The game is totaljerkface.com\'s: this is a console port, with its own launcher, controls and settings.'),
        header('Hot keys and buttons'),
        info('F1, or hold the touch pad: the quick menu.    F2: these settings.    F3: the debug readouts.'),
        info('Menus: Cross or Enter selects, Circle or Esc goes back, L1 / R1 or Q / E change tab.'),
        info('In a level: the buttons and keys of the Controller and Keyboard tabs. Camera and Pause too.'),
        header('Files'),
        info('Settings are kept in hw-settings.json and runtime-settings.json on the console.'),
    ];
}

const TABS = [
    { id: 'video', label: 'Video', rows: videoRows },
    { id: 'pad', label: 'Controller', rows: padRows },
    { id: 'kbm', label: 'Keyboard & Mouse', rows: kbmRows },
    { id: 'account', label: 'Account', rows: accountRows },
    { id: 'ui', label: 'Interface', rows: interfaceRows },
    { id: 'debug', label: 'Debug', rows: debugRows },
    { id: 'about', label: 'About', rows: aboutRows },
];

// ---------------------------------------------------------------- state
const st = {
    tab: 0, sel: 0, slot: 0, scroll: 0, rows: [], dirty: true, key: '',
    capture: null,    // { row, slot, until }
    edit: null,       // { row, kind: 'ime' | 'keys', text, caret, rep }
    confirm: null,    // the action row that was asked "are you sure"
    tabAnim: null, returnTo: null, openedAt: 0, drag: null, sprite: new ui.Sprite(), lastW: 0, lastH: 0,
};
const val = v => typeof v === 'function' ? v() : v;
const selectable = r => !!r && r.type !== 'header' && r.type !== 'info';
const current = () => st.rows[st.sel];

function geom(w, h)
{
    const pw = Math.min(1560, w - 60), ph = Math.min(900, h - 60);
    const lw = pw - TAB_W;
    return { pw, ph, px: Math.round((w - pw) / 2), py: Math.round((h - ph) / 2), lw,
        listH: ph - HEAD_H - FOOT_H, vis: Math.max(3, Math.floor((ph - HEAD_H - FOOT_H) / ROW_H)),
        chipW: Math.min(250, Math.floor((lw - 2 * PAD - 340) / 2) - 7), track: Math.min(300, lw - 2 * PAD - 340) };
}
const maxScroll = g => Math.max(0, st.rows.length - g.vis);

function buildRows(keepSel)
{
    st.rows = TABS[st.tab].rows();
    if (!keepSel) { st.sel = Math.max(0, st.rows.findIndex(selectable)); st.slot = 0; st.scroll = 0; }
    st.sel = clamp(st.sel, 0, st.rows.length - 1);
    if (!selectable(st.rows[st.sel])) st.sel = Math.max(0, st.rows.findIndex(selectable));
    st.confirm = null;
    st.dirty = true;
}
function setTab(i)
{
    if (i === st.tab) return;
    const dir = wrap(i, TABS.length) > st.tab ? 1 : -1;
    st.tab = wrap(i, TABS.length);
    st.tabAnim = { t0: H5.now(), dir };
    snd('tab');
    st.capture = st.edit = null;
    ui.typing = false;
    buildRows(false);
}
function select(i, g)
{
    if (i === st.sel) return;
    if (H5.now() - st.openedAt > 200) snd('move', { vary: 0.04 });
    st.sel = i;
    st.slot = 0;
    st.confirm = null;
    st.dirty = true;
    ensureVisible(g);
}
function ensureVisible(g)
{
    if (!g) g = geom(...ui.screenSize());
    if (st.sel < st.scroll) st.scroll = st.sel;
    if (st.sel >= st.scroll + g.vis) st.scroll = st.sel - g.vis + 1;
    // the heading above the first row of a tab stays in view
    if (st.sel === st.rows.findIndex(selectable)) st.scroll = 0;
    st.scroll = clamp(st.scroll, 0, maxScroll(g));
    st.dirty = true;
}
function moveSel(d, g)
{
    const n = st.rows.length;
    let i = st.sel;
    for (let k = 0; k < n; k++) {
        i = wrap(i + d, n);
        if (selectable(st.rows[i])) break;
    }
    select(i, g);
    st.slot = 0;
    ensureVisible(g);
}

// ---------------------------------------------------------------- what a row does
const choiceIndex = r => Math.max(0, r.options.findIndex(o => o[1] === r.get()));
function adjust(r, d)
{
    if (r.type === 'toggle') { r.set(!r.get()); snd(r.get() ? 'on' : 'off'); }
    else if (r.type === 'choice') { r.set(r.options[wrap(choiceIndex(r) + d, r.options.length)][1]); if (r.path !== 'audio.soundSet') snd('tick', { vary: 0.03 }); }
    else if (r.type === 'slider') {
        const before = r.get();
        r.set(Number(clamp(Math.round(r.get() / r.step) * r.step + d * r.step, r.min, r.max).toFixed(4)));
        // rises and falls with the value, and a dull knock at the end of the track
        if (r.get() === before) snd('denied', { gain: 0.5 });
        else snd('tick', { rate: 0.85 + 0.3 * (r.get() - r.min) / ((r.max - r.min) || 1) });
    }
    else return false;
    st.dirty = true;
    return true;
}
function resetRow(r)
{
    if (r.type === 'bind') { const from = S.binds(r.device, r.action).slice(); S.resetAction(r.device, r.action); ui.toast && ui.toast(r.label + ': back to the default', 1500); void from; }
    else if (r.path && S.defaultOf(r.path) !== undefined) S.set(r.path, S.defaultOf(r.path));
    else return;
    st.dirty = true;
}
function activate(r, nav, part)
{
    if (!selectable(r)) return;
    if (r.type === 'toggle' || r.type === 'choice') adjust(r, 1);
    else if (r.type === 'slider') adjust(r, 1);
    else if (r.type === 'bind') { snd('accept'); startCapture(r, st.slot); }
    else if (r.type === 'text') { snd('accept'); startEdit(r, nav); }
    else if (r.type === 'action') {
        if (r.confirm && st.confirm !== r) { st.confirm = r; st.dirty = true; snd(r.danger ? 'denied' : 'tab', { gain: 0.7 }); return; }
        st.confirm = null;
        st.dirty = true;
        snd('accept');
        r.run();
    }
}

// the key binder
function startCapture(r, slot)
{
    st.capture = { row: r, slot, until: H5.now() + CAPTURE_MS[r.device] };
    ui.typing = true;
    st.dirty = true;
}
function endCapture()
{
    st.capture = null;
    ui.typing = !!st.edit;
    st.dirty = true;
}
function bound(r, token)
{
    const label = r.device === 'pad' ? S.PAD_LABELS[token] : K.label(token);
    const from = S.bind(r.device, r.action, st.capture.slot, token);
    endCapture();
    snd('on');
    if (ui.toast) ui.toast(label + (from ? ': taken from ' + from.label : '') + '  >  ' + r.label, 2200);
}
function captureInput(nav, now)
{
    const c = st.capture, r = c.row;
    if (now > c.until) { endCapture(); return; }
    if (r.device === 'pad') {
        if ((K && K.pressedNow('Escape')) || (nav.mouseButtons & 2)) { endCapture(); return; }
        for (let i = 0; i < 16; i++) if ((nav.padPressed >> i) & 1) { bound(r, PAD_BY_INDEX[i]); return; }
        if (nav.stickPressed && S.PAD_TOKENS.includes(nav.stickPressed)) bound(r, nav.stickPressed);
    } else {
        if ((K && K.pressedNow('Escape')) || (nav.padPressed & 2)) { endCapture(); return; }
        for (const e of nav.keys) {
            if (!e.down) continue;
            if (K.reserved.has(e.code)) { snd('denied'); ui.toast && ui.toast(e.code + ' is the port\'s own key: pick another', 2000); continue; }
            bound(r, e.code);
            return;
        }
        for (let i = 0; i < 5; i++) if ((nav.mouseButtons >> i) & 1) { bound(r, 'Mouse' + i); return; }
    }
    // (the countdown shows in whole seconds)
}

// text: the console's keyboard (a controller), or typed here (a USB keyboard)
function startEdit(r, nav)
{
    const value = String(r.get() || '');
    const typed = nav.device === 'kbm' && K && K.keyboard;
    if (!typed) {
        if (H5.imeOpen && H5.imeOpen(r.title || r.label, value, r.max || 0, false)) { st.edit = { row: r, kind: 'ime' }; st.dirty = true; return; }
        if (!(K && K.keyboard)) { ui.toast && ui.toast('The console\'s keyboard is not available here', 2500); return; }
    }
    st.edit = { row: r, kind: 'keys', text: value, caret: value.length, rep: null };
    ui.typing = true;
    st.dirty = true;
}
function finishEdit(ok, value)
{
    const e = st.edit;
    st.edit = null;
    ui.typing = !!st.capture;
    st.dirty = true;
    if (ok) e.row.set(value);
}
function editKey(e, ev)
{
    const code = ev.code;
    const max = e.row.max || 128;
    const t = e.text, c = e.caret;
    const ctrl = K.isDown('ControlLeft') || K.isDown('ControlRight'), alt = K.isDown('AltLeft') || K.isDown('AltRight');
    if (code === 'Backspace') { if (c > 0) { e.text = t.slice(0, c - 1) + t.slice(c); e.caret = c - 1; } }
    else if (code === 'Delete') e.text = t.slice(0, c) + t.slice(c + 1);
    else if (code === 'ArrowLeft') e.caret = Math.max(0, c - 1);
    else if (code === 'ArrowRight') e.caret = Math.min(t.length, c + 1);
    else if (code === 'Home') e.caret = 0;
    else if (code === 'End') e.caret = t.length;
    else {
        const ch = K.keyOf(ev);
        if (ch.length !== 1 || ctrl || alt || t.length >= max) return false;
        e.text = t.slice(0, c) + ch + t.slice(c);
        e.caret = c + 1;
    }
    st.dirty = true;
    return true;
}
function editInput(nav, now)
{
    const e = st.edit;
    if (e.kind === 'ime') {
        const r = H5.imePoll ? H5.imePoll() : null;
        if (r === 0) return;
        if (r && r[0] === 1) finishEdit(true, String(r[1] || '')); else finishEdit(false);
        return;
    }
    if ((K && K.pressedNow('Escape')) || (nav.padPressed & 2) || (nav.mouseButtons & 2)) { finishEdit(false); return; }
    if ((nav.padPressed & 1)) { finishEdit(true, e.text); return; }
    for (const ev of nav.keys) {
        if (!ev.down) continue;
        if (ev.code === 'Enter' || ev.code === 'NumpadEnter') { finishEdit(true, e.text); return; }
        if (editKey(e, ev)) e.rep = { ev, at: now + 450 };
    }
    if (e.rep) {
        if (!K.isDown(e.rep.ev.code)) e.rep = null;
        else if (now >= e.rep.at) { e.rep.at = now + 35; editKey(e, e.rep.ev); }
    }
}

// ---------------------------------------------------------------- the mouse: where things are
const tabRect = (g, i) => ({ x: g.px, y: g.py + HEAD_H + 12 + i * 66, w: TAB_W, h: 62 });
const rowY = (g, i) => g.py + HEAD_H + (i - st.scroll) * ROW_H;
const valueRight = g => g.px + TAB_W + g.lw - PAD;
const chipX = (g, slot) => valueRight(g) - 2 * g.chipW - 14 + slot * (g.chipW + 14);
const trackX = g => valueRight(g) - 120 - g.track;
function hitTest(g, x, y)
{
    for (let i = 0; i < TABS.length; i++) {
        const t = tabRect(g, i);
        if (x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h) return { tab: i };
    }
    const lx = g.px + TAB_W;
    if (x < lx || x >= lx + g.lw || y < g.py + HEAD_H || y >= g.py + HEAD_H + g.vis * ROW_H) return null;
    const i = st.scroll + Math.floor((y - g.py - HEAD_H) / ROW_H);
    if (i >= st.rows.length) return null;
    const r = st.rows[i];
    const hit = { row: i };
    if (r.type === 'bind') hit.slot = x >= chipX(g, 1) - 7 ? 1 : 0;
    return hit;
}
function sliderTo(g, r, x)
{
    const t = clamp((x - trackX(g)) / g.track, 0, 1);
    const v = Number((Math.round((r.min + t * (r.max - r.min)) / r.step) * r.step).toFixed(4));
    r.set(clamp(v, r.min, r.max));
    st.dirty = true;
}

// ---------------------------------------------------------------- input
function close()
{
    snd('back');
    if (st.capture || st.edit) { st.capture = null; st.edit = null; ui.typing = false; }
    ui.closeScreen(screen);
}
function pointerInput(nav, g)
{
    const m = nav.mouse;
    if (st.drag && !(K && (K.mouse.buttons & 1))) st.drag = null;
    if (st.drag) { sliderTo(g, st.drag, m.x); return; }
    if (!m.active) return;
    const h = hitTest(g, m.x, m.y);
    if (m.moved && h && h.row !== undefined && selectable(st.rows[h.row])) {
        select(h.row, g);
        if (h.slot !== undefined && st.slot !== h.slot) { st.slot = h.slot; st.dirty = true; }
    }
    if (!m.clicked || !h) return;
    if (h.tab !== undefined) { setTab(h.tab); return; }
    const r = st.rows[h.row];
    if (!selectable(r)) return;
    select(h.row, g);
    if (r.type === 'bind') { st.slot = h.slot; startCapture(r, h.slot); }
    else if (r.type === 'slider') {
        if (m.x >= trackX(g) - 12 && m.x <= trackX(g) + g.track + 12) { sliderTo(g, r, m.x); st.drag = r; }
        else adjust(r, m.x < trackX(g) ? -1 : 1);
    } else if (r.type === 'choice') adjust(r, m.x < valueRight(g) - 200 ? -1 : 1);
    else activate(r, nav);
}
function input(nav, now)
{
    const g = geom(...ui.screenSize());
    if (now - st.openedAt < 120) return;   // (the press that opened it is still down)
    if (st.edit) { editInput(nav, now); return; }
    if (st.capture) { captureInput(nav, now); return; }
    pointerInput(nav, g);
    if (st.capture || st.edit) return;
    const r = current();
    if (nav.back) { if (st.confirm) { st.confirm = null; st.dirty = true; } else close(); return; }
    if (nav.prev) setTab(st.tab - 1);
    if (nav.next) setTab(st.tab + 1);
    if (nav.step === 0) moveSel(-1, g);
    else if (nav.step === 1) moveSel(1, g);
    else if (nav.step === 2 || nav.step === 3) {
        const d = nav.step === 2 ? -1 : 1;
        if (r && r.type === 'bind') { const s = clamp(st.slot + d, 0, 1); if (s !== st.slot) { st.slot = s; st.dirty = true; } }
        else if (r) adjust(r, d);
    }
    if (nav.scroll) { st.scroll = clamp(st.scroll + nav.scroll, 0, maxScroll(g)); st.dirty = true; }
    if (nav.accept && r) activate(r, nav);
    if (nav.square && r) resetRow(r);
    if (nav.triangle && r && r.type === 'bind' && S.binds(r.device, r.action).length > st.slot) { S.unbind(r.device, r.action, st.slot); st.dirty = true; }
    if (nav.accept || nav.square || nav.triangle || nav.step >= 0) { if (st.confirm && st.confirm !== current()) { st.confirm = null; st.dirty = true; } }
}

// ---------------------------------------------------------------- the picture
function fit(ctx, s, maxW)
{
    s = String(s);
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 1 && ctx.measureText(s + '...').width > maxW) s = s.slice(0, -1);
    return s + '...';
}
function lines(ctx, s, maxW, n)
{
    const words = String(s).split(' ');
    const out = [];
    let line = '';
    for (const w of words) {
        const t = line ? line + ' ' + w : w;
        if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
    if (out.length > n) { out.length = n; out[n - 1] = fit(ctx, out[n - 1] + '...', maxW); }
    return out;
}
function chip(ctx, x, cy, label)
{
    ctx.font = font(18, true);
    const w = ctx.measureText(label).width + 22;
    ctx.fillStyle = '#2b2b33';
    ctx.beginPath(); ctx.roundRect(x, cy - 15, w, 30, 9); ctx.fill();
    ctx.fillStyle = '#e8e8e8';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 11, cy + 1);
    return w;
}
function dots(ctx, x, cy, n, right)
{
    const shown = Math.min(n, 24);
    let x0 = right ? x - shown * 15 : x;
    for (let i = 0; i < shown; i++) { ctx.beginPath(); ctx.arc(x0 + 6 + i * 15, cy, 4.5, 0, Math.PI * 2); ctx.fill(); }
    return shown * 15;
}
const tokenLabel = (device, t) => device === 'pad' ? (S.PAD_LABELS[t] || t) : K.label(t);

function drawRow(ctx, g, r, i, y, chosen)
{
    const x0 = TAB_W, w = g.lw, cy = y + ROW_H / 2;
    const right = x0 + w - PAD;
    if (r.type === 'header') {
        ctx.fillStyle = ACCENT;
        ctx.font = font(20, true);
        ctx.textAlign = 'left';
        ctx.fillText(String(val(r.label)).toUpperCase(), x0 + PAD, y + ROW_H - 18);
        return;
    }
    if (r.type === 'info') {
        const tone = val(r.tone);
        ctx.font = font(21, false);
        ctx.fillStyle = tone === 'warn' ? '#ffb454' : tone === 'dim' ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.72)';
        ctx.textAlign = 'left';
        const ls = lines(ctx, val(r.text), w - 2 * PAD, 2);
        ls.forEach((l, k) => ctx.fillText(l, x0 + PAD, cy + (k - (ls.length - 1) / 2) * 25));
        return;
    }
    if (chosen) {
        ctx.fillStyle = ACCENT;
        ctx.beginPath(); ctx.roundRect(x0 + 14, y + 4, w - 28, ROW_H - 8, 12); ctx.fill();
    }
    const ink = chosen ? '#17171c' : r.danger ? '#ff8d7a' : '#f0f0f0';
    const dim = chosen ? 'rgba(23,23,28,0.7)' : 'rgba(255,255,255,0.55)';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = ink;
    ctx.font = font(27, chosen);
    let label = r.label;
    if (r.type === 'action' && st.confirm === r) label += '?  Press again';
    ctx.fillText(fit(ctx, label, w - 2 * PAD - (r.type === 'action' ? 0 : 330)), x0 + PAD + 8, cy + 1);
    if (r.type === 'action') {
        if (r.hot && r.hot() && !chosen) { ctx.fillStyle = '#ffb454'; ctx.beginPath(); ctx.arc(x0 + w - PAD - 8, cy, 7, 0, Math.PI * 2); ctx.fill(); }
        return;
    }
    if (r.type === 'toggle') {
        const on = r.get();
        const tw = 76, th = 36, tx = right - tw, ty = cy - th / 2;
        ctx.fillStyle = on ? '#3ddc84' : chosen ? 'rgba(23,23,28,0.45)' : '#55555e';
        ctx.beginPath(); ctx.roundRect(tx, ty, tw, th, th / 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(on ? tx + tw - th / 2 : tx + th / 2, cy, th / 2 - 4, 0, Math.PI * 2); ctx.fill();
    } else if (r.type === 'slider') {
        const v = r.get(), t = (v - r.min) / (r.max - r.min);
        const tx = x0 + w - PAD - 120 - g.track, ty = cy;
        ctx.fillStyle = chosen ? 'rgba(23,23,28,0.3)' : 'rgba(255,255,255,0.18)';
        ctx.beginPath(); ctx.roundRect(tx, ty - 4, g.track, 8, 4); ctx.fill();
        ctx.fillStyle = chosen ? '#17171c' : ACCENT;
        ctx.beginPath(); ctx.roundRect(tx, ty - 4, g.track * t, 8, 4); ctx.fill();
        ctx.beginPath(); ctx.arc(tx + g.track * t, ty, 12, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = ink;
        ctx.font = font(26, chosen);
        ctx.textAlign = 'right';
        ctx.fillText(r.fmt(v), right, cy + 1);
    } else if (r.type === 'choice') {
        const v = r.options[choiceIndex(r)][0];
        ctx.font = font(26, chosen);
        ctx.textAlign = 'right';
        const rr = right - (chosen ? 24 : 0);
        ctx.fillStyle = ink;
        ctx.fillText(v, rr, cy + 1);
        if (chosen) {
            const tw = ctx.measureText(v).width;
            ctx.beginPath();
            ctx.moveTo(rr - tw - 24, cy); ctx.lineTo(rr - tw - 14, cy - 8); ctx.lineTo(rr - tw - 14, cy + 8); ctx.closePath();
            ctx.moveTo(rr + 22, cy); ctx.lineTo(rr + 12, cy - 8); ctx.lineTo(rr + 12, cy + 8); ctx.closePath();
            ctx.fill();
        }
    } else if (r.type === 'text') {
        const editing = st.edit && st.edit.row === r;
        const v = editing && st.edit.kind === 'keys' ? st.edit.text : String(r.get() || '');
        const bx = right - 460;
        ctx.fillStyle = chosen ? 'rgba(23,23,28,0.14)' : 'rgba(255,255,255,0.08)';
        ctx.beginPath(); ctx.roundRect(bx, cy - 24, 460, 48, 10); ctx.fill();
        if (editing) { ctx.strokeStyle = chosen ? '#17171c' : ACCENT; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(bx + 1, cy - 23, 458, 46, 9); ctx.stroke(); }
        ctx.fillStyle = ink;
        ctx.textAlign = 'left';
        ctx.font = font(25, false);
        const caretOn = editing && st.edit.kind === 'keys' && Math.floor(H5.now() / 500) % 2 === 0;
        if (editing && st.edit.kind === 'ime') { ctx.fillStyle = dim; ctx.fillText('typing on the console keyboard...', bx + 16, cy + 1); }
        else if (r.mask) {
            const n = v.length, sx = bx + 16;
            if (n) dots(ctx, sx, cy, n, false); else { ctx.fillStyle = dim; ctx.fillText('not set', sx, cy + 1); }
            if (caretOn) { ctx.fillStyle = ink; ctx.fillRect(sx + Math.min(st.edit.caret, 24) * 15, cy - 13, 2, 26); }
        } else {
            if (v) ctx.fillText(fit(ctx, v, 430), bx + 16, cy + 1); else { ctx.fillStyle = dim; ctx.fillText('not set', bx + 16, cy + 1); }
            if (caretOn) { const cx = bx + 16 + ctx.measureText(v.slice(0, st.edit.caret)).width; ctx.fillStyle = ink; ctx.fillRect(cx, cy - 13, 2, 26); }
        }
    } else if (r.type === 'bind') {
        const list = S.binds(r.device, r.action);
        for (let s = 0; s < 2; s++) {
            const cx = chipX(g, s) - g.px - 0, picked = chosen && st.slot === s;
            const capturing = st.capture && st.capture.row === r && st.capture.slot === s;
            const token = list[s];
            ctx.fillStyle = capturing ? '#ff6a5a' : picked ? '#17171c' : 'rgba(255,255,255,0.1)';
            ctx.beginPath(); ctx.roundRect(cx, cy - 22, g.chipW, 44, 10); ctx.fill();
            ctx.textAlign = 'center';
            ctx.font = font(22, picked || capturing);
            if (capturing) {
                ctx.fillStyle = '#ffffff';
                const left = Math.max(0, Math.ceil((st.capture.until - H5.now()) / 1000));
                ctx.fillText(fit(ctx, 'Press one...  ' + left, g.chipW - 16), cx + g.chipW / 2, cy + 1);
            } else {
                ctx.fillStyle = picked ? '#ffffff' : token ? ink : dim;
                ctx.fillText(fit(ctx, token ? tokenLabel(r.device, token) : 'none', g.chipW - 16), cx + g.chipW / 2, cy + 1);
            }
        }
    }
}

function hints(ctx, g, y)
{
    const dev = ui.nav.device;
    let list;
    const r = current();
    if (st.capture) {
        const left = Math.max(0, Math.ceil((st.capture.until - H5.now()) / 1000));
        list = [{ text: st.capture.row.device === 'pad' ? 'Press the button or push the stick to bind it' : 'Press the key or click the mouse button to bind it' },
            { chip: 'Esc', text: 'cancels  (' + left + ' s)' }];
    } else if (st.edit) {
        list = st.edit.kind === 'ime' ? [{ text: 'The console\'s keyboard is open' }]
            : [{ chip: 'Enter', text: 'Done' }, { chip: 'Esc', text: 'Cancel' }, { text: 'Type with the keyboard' }];
    } else if (dev === 'kbm') {
        list = [{ chip: 'Enter', text: 'Select' }, { chip: 'Left/Right', text: 'Change' }, { chip: 'Q E', text: 'Tabs' }, { chip: 'R', text: 'Default' }];
        if (r && r.type === 'bind') list.push({ chip: 'Del', text: 'Clear' });
        list.push({ chip: 'Esc', text: 'Back' });
    } else {
        list = [{ icon: 'cross', text: 'Select' }, { icon: 'leftright', text: 'Change' }, { chip: 'L1 R1', text: 'Tabs' }, { chip: 'Square', text: 'Default' }];
        if (r && r.type === 'bind') list.push({ chip: 'Triangle', text: 'Clear' });
        list.push({ icon: 'circle', text: 'Back' });
    }
    let x = TAB_W + PAD;
    ctx.textAlign = 'left';
    for (const h of list) {
        if (h.icon) { buttonIcon(ctx, x + 15, y, h.icon); x += 38; }
        else if (h.chip) x += chip(ctx, x, y, h.chip) + 8;
        ctx.font = font(21, false);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillText(h.text, x, y + 1);
        x += ctx.measureText(h.text).width + 30;
    }
}

function render(g, now)
{
    const { pw, ph } = g;
    const ctx = st.sprite.begin(pw, ph);
    // the panel
    ctx.fillStyle = 'rgba(20, 20, 26, 0.97)';
    ctx.beginPath(); ctx.roundRect(0, 0, pw, ph, 24); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(1, 1, pw - 2, ph - 2, 23); ctx.stroke();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    // the heading
    ctx.fillStyle = '#ffffff';
    ctx.font = font(40, true);
    ctx.fillText('Settings', PAD + 6, HEAD_H / 2 - 6);
    ctx.fillStyle = ACCENT;
    ctx.fillRect(PAD + 6, HEAD_H - 26, 64, 5);
    // which devices are there
    const devs = [['Controller', raw[0] > 0], ['Keyboard', !!(K && K.keyboard)], ['Mouse', !!(K && K.mouseDevice)]];
    ctx.font = font(21, false);
    ctx.textAlign = 'right';
    let rx = pw - PAD - 4;
    for (let i = devs.length - 1; i >= 0; i--) {
        const [name, on] = devs[i];
        ctx.fillStyle = on ? '#e8e8e8' : 'rgba(255,255,255,0.4)';
        ctx.fillText(name, rx, HEAD_H / 2 - 6);
        const tw = ctx.measureText(name).width;
        ctx.fillStyle = on ? '#3ddc84' : '#55555e';
        ctx.beginPath(); ctx.arc(rx - tw - 14, HEAD_H / 2 - 6, 6, 0, Math.PI * 2); ctx.fill();
        rx -= tw + 14 + 6 + 26;
    }
    // the tabs
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.fillRect(0, HEAD_H, TAB_W, ph - HEAD_H - 1);
    TABS.forEach((t, i) => {
        const y = HEAD_H + 12 + i * 66, on = i === st.tab;
        if (on) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
            ctx.beginPath(); ctx.roundRect(12, y, TAB_W - 24, 62, 12); ctx.fill();
            ctx.fillStyle = ACCENT;
            ctx.fillRect(12, y + 12, 5, 38);
        }
        ctx.fillStyle = on ? '#ffffff' : 'rgba(255, 255, 255, 0.6)';
        ctx.font = font(26, on);
        ctx.textAlign = 'left';
        ctx.fillText(t.label, 38, y + 32);
    });
    // the rows
    ctx.save();
    ctx.beginPath(); ctx.rect(TAB_W, HEAD_H, g.lw, g.vis * ROW_H); ctx.clip();
    // a tab change: the rows slide in from the side they are on, and fade up
    const ta = st.tabAnim, tt = ta ? clamp((now - ta.t0) / TAB_MS, 0, 1) : 1;
    if (ta) {
        const e = easeOut(tt);
        ctx.translate(ta.dir * (1 - e) * 70, 0);
        ctx.globalAlpha = 0.15 + 0.85 * e;
    }
    for (let k = 0; k < g.vis; k++) {
        const i = st.scroll + k;
        if (i >= st.rows.length) break;
        drawRow(ctx, g, st.rows[i], i, HEAD_H + k * ROW_H, i === st.sel);
    }
    ctx.restore();
    if (ta && tt >= 1) st.tabAnim = null;
    if (st.rows.length > g.vis) {
        const th = g.vis * ROW_H, bh = Math.max(40, th * g.vis / st.rows.length), by = HEAD_H + (th - bh) * (st.scroll / maxScroll(g));
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath(); ctx.roundRect(pw - 14, by, 6, bh, 3); ctx.fill();
    }
    // what the row is, and the buttons
    const r = current();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(TAB_W + PAD, ph - FOOT_H + 4, g.lw - 2 * PAD, 1);
    ctx.font = font(21, false);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.textAlign = 'left';
    const help = r && r.help ? r.help : '';
    lines(ctx, help, g.lw - 2 * PAD, 1).forEach(l => ctx.fillText(l, TAB_W + PAD, ph - FOOT_H + 30));
    hints(ctx, g, ph - 28);
    st.sprite.commit();
    st.dirty = false;
}

const liveKey = () => [raw[0] > 0, K && K.keyboard, K && K.mouseDevice, st.capture ? Math.ceil((st.capture.until - H5.now()) / 1000) : '', st.edit && st.edit.kind === 'keys' ? Math.floor(H5.now() / 500) % 2 : '',
    pending(), ui.nav.device].join();
function draw(now, w, h)
{
    const g = geom(w, h);
    const key = w + 'x' + h + liveKey();
    if (st.tabAnim) st.dirty = true;   // (the slide is redrawn each frame until it is over)
    if (st.dirty || key !== st.key) {
        st.key = key;
        render(g, now);
    }
    const t = clamp((now - st.openedAt) / POP_MS, 0, 1), e = easeOut(Math.min(1, t * 1.4));
    if (st.returnTo && st.returnTo.drawBackdrop) st.returnTo.drawBackdrop(now, w, h);
    fill(0, 0, w, h, 0, 0, 0, 0.6 * e);
    // the panel pops up from a little smaller, past its size and back
    const sc = 0.9 + 0.1 * easeBack(t), pw = st.sprite.w * sc, ph = st.sprite.h * sc;
    H5.gl.overlayDraw(st.sprite.id, Math.round(g.px + (st.sprite.w - pw) / 2), Math.round(g.py + (st.sprite.h - ph) / 2 + (1 - e) * 18), Math.round(pw), Math.round(ph), 1, 1, 1, e);
}

// ---------------------------------------------------------------- the screen
const screen = {
    name: 'settings',
    pause: true,
    open() {
        st.openedAt = H5.now();
        st.tabAnim = null;
        snd('accept', { gain: 0.8 });
        st.capture = st.edit = null;
        st.drag = null;
        buildRows(true);
        st.dirty = true;
    },
    close(replacing) {
        st.capture = st.edit = null;
        st.drag = null;
        ui.typing = false;
        S.saveNow();
        ui.saveSettings();
        if (!replacing && st.returnTo) { const back = st.returnTo; st.returnTo = null; ui.openScreen(back); }
        else if (!replacing) st.returnTo = null;
    },
    // leave the settings for something else (a quick menu action that needs the game: no way back to this screen)
    closeFor(keepReturn) {
        if (!keepReturn) st.returnTo = null;
        ui.closeScreen(screen);
    },
    input,
    draw,
};

function open(tabId, opts)
{
    if (ui.menuOpen() && !ui.modal) ui.closeMenu();
    const cur = ui.modal;
    if (cur === screen) { if (tabId) { const i = TABS.findIndex(t => t.id === tabId); if (i >= 0) setTab(i); } return; }
    st.returnTo = cur && cur.name !== 'settings' ? cur : null;
    screen.pause = !st.returnTo;
    const i = tabId ? TABS.findIndex(t => t.id === tabId) : -1;
    if (i >= 0) { st.tab = i; buildRows(false); }
    else buildRows(true);
    ui.openScreen(screen);
}

ui.hotkeys.F2 = () => { if (ui.modal === screen) close(); else open(); };
ui.menuItems.push({ label: 'Settings', action: () => { ui.closeMenu(); open(); } });
G.HW_SETTINGS_UI = { open, close, TABS: TABS.map(t => t.id), screen, state: st };

})(globalThis.__h5);
