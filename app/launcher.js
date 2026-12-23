// Happy Wheels on h5: the launcher. A start-up animation with its sounds (a wheel rolling in from the left, the
// title's letters dropping with a bounce, a thud on each landing), then a menu: Play, Settings, Controls, Account,
// Quit. Controller, keyboard and mouse all work in it.
//
// The game loads behind it (the launcher does not pause the page), so the menu costs no start-up time: Play waits
// only for what the game has not finished. "Ready" is what the runtime can tell: the game's own "loaded" call, or
// its first dozens of frames drawn with nothing left downloading. The bar under the menu does not pretend to know a
// percentage; it moves while the game loads and fills when it is there.
//
// Settings > Interface > Launcher: Menu (the animation, then this menu), Animation only (the animation, then
// straight into the game), Off. Any press skips the animation.
//
// How it is drawn: everything that moves is a picture made once and then placed (and scaled, for the squash of a
// landing) each frame; nothing is drawn again per frame but the wheel's turn (12 pictures made in advance).
// The sounds are on the same clock as the pictures: each landing's thud is played on the frame its letter lands
// (app/sfx.js), so a slow frame moves the two together.
(function (H5) {
'use strict';
const G = globalThis;
const J = H5.js;
const ui = J.ui;
const K = J.kbm;
const S = G.HW_PREFS;
const N = H5.gl;
const { fill, ACCENT } = ui;

const INTRO_MS = 3600, LEAVE_MS = 520, READY_FRAMES = 45, MIN_MS = 1500, GIVE_UP_MS = 25000;
// the game is not started while the animation runs (it would make it stutter): Play starts it, a moment later so that
// the "starting" text is on the screen before the game's scripts hold the frames up
const BEGIN_DELAY_MS = 160, NET_TEST_FRAMES = 20;
const TITLE = 'HAPPY WHEELS';
const ITEMS = [
    { id: 'play', label: 'Play' },
    { id: 'settings', label: 'Settings' },
    { id: 'controls', label: 'Controls' },
    { id: 'account', label: 'Account' },
    { id: 'quit', label: 'Quit' },
];
const TIPS = [
    'Hold the touch pad, or press F1, for the quick menu in a level',
    'Every button and key can be changed under Settings',
    'Settings > Video: a higher render scale gives a sharper picture',
    'Settings > Account keeps your sign-in so it is filled in for you',
    'A USB keyboard types into the game\'s fields',
    'Settings > Debug has an input viewer and a frame graph',
];
// a letter drops with a bounce: it touches the ground at these fractions of its fall, hitting less hard each time
const CONTACTS = [[0.3636, 1], [0.7273, 0.5], [0.9091, 0.25], [1, 0.12]];
const LETTER_START = 350, LETTER_STEP = 85, LETTER_FALL = 780;
// (a font that is there from the first frame: the game's own is not loaded yet)
const F = (px, bold) => (bold ? 'bold ' : '') + Math.round(px) + 'px sans-serif';
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const wrap = (v, n) => ((v % n) + n) % n;
const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const back = t => { t = clamp(t, 0, 1) - 1; return 1 + 2.70158 * t * t * t + 1.70158 * t * t; };   // (past 1 and back)
const bounce = t => {
    t = clamp(t, 0, 1);
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) { t -= 1.5 / 2.75; return 7.5625 * t * t + 0.75; }
    if (t < 2.5 / 2.75) { t -= 2.25 / 2.75; return 7.5625 * t * t + 0.9375; }
    t -= 2.625 / 2.75;
    return 7.5625 * t * t + 0.984375;
};
const mb = b => (b / 1048576).toFixed(1) + ' MB';
const sfx = (name, o) => { const x = G.HW_SFX; return x && x.enabled ? x.play(name, o) : null; };

const L = {
    active: false, phase: 'intro', mode: 'menu', t0: 0, leaveAt: 0, sel: 0, confirmQuit: false,
    boot: false, ready: false, loadedSignal: false, drawn0: 0, startedAt: 0, beginDue: 0, netTried: false, wantPlay: false, wantAt: 0, status: '', statusDirty: true,
    menuAt: 0, labelsDirty: true, hintsKey: '', tip: 0, tipAt: 0, size: '', a: null,
    events: [], pill: { y: 0, v: 0, init: false }, selAmt: ITEMS.map(() => 0), press: -1e9, lastFrame: 0, rollVoice: null,
};

// ---------------------------------------------------------------- the pictures (made once for a screen size)
function glow(sp, size, stops)
{
    const c = sp.begin(size, size), g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [at, col] of stops) g.addColorStop(at, col);
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
    sp.commit();
}
function build(w, h)
{
    const s = clamp(Math.min(w / 1920, h / 1080), 0.5, 1.5);
    const A = { s, w, h };
    // the sky: a gradient, as a thin picture stretched over the screen
    A.sky = new ui.Sprite();
    let ctx = A.sky.begin(4, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#2f78b8'); g.addColorStop(0.55, '#1b4a7a'); g.addColorStop(1, '#0c2038');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
    A.sky.commit();
    // dark corners
    A.vignette = new ui.Sprite();
    glow(A.vignette, 128, [[0, 'rgba(0, 0, 0, 0)'], [0.55, 'rgba(0, 0, 0, 0)'], [1, 'rgba(0, 0, 0, 0.6)']]);
    // diagonal stripes that repeat every `period` px sideways: scrolled one period and they are where they were
    A.period = Math.round(260 * s);
    const sw = Math.ceil((w + A.period) / 2), sh = Math.ceil(h / 2);
    A.stripes = new ui.Sprite();
    ctx = A.stripes.begin(sw, sh);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
    const p = A.period / 2, slant = sh * 0.55, bw = p * 0.42;
    for (let x = -slant - p; x < sw + p; x += p) {
        ctx.beginPath();
        ctx.moveTo(x + slant, 0); ctx.lineTo(x + slant + bw, 0); ctx.lineTo(x + bw, sh); ctx.lineTo(x, sh);
        ctx.closePath();
        ctx.fill();
    }
    A.stripes.commit();
    A.stripesW = sw * 2; A.stripesH = sh * 2;
    // specks in the air, and the wheel's shadow
    A.dot = new ui.Sprite();
    glow(A.dot, 32, [[0, 'rgba(255, 255, 255, 0.95)'], [0.4, 'rgba(255, 255, 255, 0.4)'], [1, 'rgba(255, 255, 255, 0)']]);
    A.shadow = new ui.Sprite();
    ctx = A.shadow.begin(128, 32);
    ctx.translate(64, 16); ctx.scale(1, 0.25);
    const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, 64);
    sg.addColorStop(0, 'rgba(0, 0, 0, 0.7)'); sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(-64, -64, 128, 128);
    A.shadow.commit();
    A.motes = [];
    for (let i = 0; i < 38; i++) {
        const r = (a, b) => a + ((i * 9301 + 49297 + a * 7) % 233280) / 233280 * (b - a);
        A.motes.push({ x: r(0, w), y: r(0, h * 0.82), vx: r(-0.012, 0.03) * s, vy: -r(0.006, 0.03) * s, size: r(5, 17) * s, ph: r(0, 6.3), a: r(0.15, 0.45) });
    }
    // the ground
    A.groundY = Math.round(h * 0.84);
    // the wheel: 12 turns of a quarter circle (four spokes look the same every 90 degrees)
    A.wheelSize = Math.round(170 * s);
    A.wheels = [];
    for (let i = 0; i < 12; i++) {
        const sp = new ui.Sprite();
        const c = sp.begin(A.wheelSize, A.wheelSize);
        const r = A.wheelSize / 2 - 4, cx = A.wheelSize / 2;
        c.translate(cx, cx);
        c.fillStyle = '#16161c';
        c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = '#3a3a46'; c.lineWidth = r * 0.07;
        c.beginPath(); c.arc(0, 0, r * 0.93, 0, Math.PI * 2); c.stroke();
        c.fillStyle = ACCENT;
        c.beginPath(); c.arc(0, 0, r * 0.66, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#e0a800';
        c.beginPath(); c.arc(0, 0, r * 0.56, 0, Math.PI * 2); c.fill();
        c.rotate(i / 12 * Math.PI / 2);
        c.fillStyle = ACCENT;
        for (let k = 0; k < 4; k++) {
            c.rotate(Math.PI / 2);
            c.beginPath(); c.roundRect(-r * 0.07, -r * 0.62, r * 0.14, r * 0.56, r * 0.04); c.fill();
        }
        c.fillStyle = '#16161c';
        c.beginPath(); c.arc(0, 0, r * 0.17, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#cfcfd8';
        c.beginPath(); c.arc(0, 0, r * 0.07, 0, Math.PI * 2); c.fill();
        sp.commit();
        A.wheels.push(sp);
    }
    // the title: two pictures a letter (the letter, and a white one that glints over it), each a little tilted
    A.letters = [];
    const px = 176 * s;
    let total = 0;
    for (let i = 0; i < TITLE.length; i++) {
        const ch = TITLE[i];
        if (ch === ' ') { A.letters.push({ ch, adv: px * 0.34 }); total += px * 0.34; continue; }
        const sp = new ui.Sprite(), gl = new ui.Sprite();
        let c = sp.begin(8, 8);
        c.font = F(px, true);
        const tw = c.measureText(ch).width;
        const pad = px * 0.22;
        const W = Math.ceil(tw + pad * 2), H = Math.ceil(px * 1.5);
        for (const [target, face] of [[sp, true], [gl, false]]) {
            c = target.begin(W, H);
            c.font = F(px, true);
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.translate(W / 2, H / 2);
            c.rotate(((i * 7) % 5 - 2) * 0.022);
            c.lineJoin = 'round';
            if (face) {
                c.lineWidth = px * 0.17; c.strokeStyle = '#10151f';
                c.strokeText(ch, 0, px * 0.02);
                c.lineWidth = px * 0.09; c.strokeStyle = '#ffffff';
                c.strokeText(ch, 0, px * 0.02);
                c.fillStyle = ACCENT;
                c.fillText(ch, 0, px * 0.02);
                c.globalCompositeOperation = 'source-atop';
                c.fillStyle = 'rgba(255, 255, 255, 0.28)';
                c.fillRect(-W / 2, -H / 2, W, H * 0.46);   // (a light top half)
            } else {
                c.fillStyle = '#ffffff';
                c.fillText(ch, 0, px * 0.02);
            }
            target.commit();
        }
        const adv = tw + px * 0.03;
        A.letters.push({ ch, sp, gl, adv, W, H });
        total += adv;
    }
    A.titleW = total;
    A.titlePx = px;
    // the subtitle: spaced capitals
    A.sub = new ui.Sprite();
    ctx = A.sub.begin(10, 10);
    ctx.font = F(36 * s, true);
    const text = 'PS4 EDITION', gap = 14 * s;
    let tw = 0;
    for (const ch of text) tw += ctx.measureText(ch).width + gap;
    ctx = A.sub.begin(Math.ceil(tw + 8), Math.ceil(52 * s));
    ctx.font = F(36 * s, true);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    let x = 4;
    for (const ch of text) { ctx.fillText(ch, x, 26 * s); x += ctx.measureText(ch).width + gap; }
    A.sub.commit();
    // the bottom corners
    A.corner = new ui.Sprite();
    ctx = A.corner.begin(Math.ceil(520 * s), Math.ceil(36 * s));
    ctx.font = F(20 * s, false);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.textAlign = 'right';
    ctx.fillText('F1 quick menu   F2 settings   F3 debug', ctx.canvas.width - 4, 18 * s);
    A.corner.commit();
    A.ver = new ui.Sprite();
    ctx = A.ver.begin(Math.ceil(300 * s), Math.ceil(36 * s));
    ctx.font = F(20 * s, false);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillText('Happy Wheels on PS4' + (ui.version ? '  ' + ui.version : ''), 4, 18 * s);
    A.ver.commit();
    A.skip = new ui.Sprite();
    ctx = A.skip.begin(Math.ceil(600 * s), Math.ceil(40 * s));
    ctx.font = F(24 * s, false);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.fillText('Press any button to skip', ctx.canvas.width / 2, 20 * s);
    A.skip.commit();
    // the menu: the highlight, its pointer, and each item twice (white for resting, dark for the highlighted)
    A.pill = new ui.Sprite();
    ctx = A.pill.begin(Math.ceil(MENU_W * s), Math.ceil((ITEM_H - 14) * s));
    ctx.fillStyle = ACCENT;
    ctx.beginPath(); ctx.roundRect(0, 0, ctx.canvas.width, ctx.canvas.height, 16 * s); ctx.fill();
    A.pill.commit();
    A.arrow = new ui.Sprite();
    ctx = A.arrow.begin(Math.ceil(28 * s), Math.ceil(36 * s));
    ctx.fillStyle = ACCENT;
    ctx.beginPath(); ctx.moveTo(2 * s, 2 * s); ctx.lineTo(26 * s, 18 * s); ctx.lineTo(2 * s, 34 * s); ctx.closePath(); ctx.fill();
    A.arrow.commit();
    A.items = ITEMS.map(() => ({ light: new ui.Sprite(), dark: new ui.Sprite() }));
    A.status = new ui.Sprite();
    A.hints = new ui.Sprite();
    A.tipSprite = new ui.Sprite();
    L.labelsDirty = L.statusDirty = true;
    L.hintsKey = '';
    L.tipAt = 0;
    L.pill.init = false;
    return A;
}
function assets(w, h)
{
    const key = w + 'x' + h;
    if (L.size !== key || !L.a) { L.size = key; L.a = build(w, h); }
    return L.a;
}

// ---------------------------------------------------------------- layout
const MENU_W = 520, ITEM_H = 68;
function layout(A)
{
    const { s, w, h } = A;
    return {
        titleY: Math.round(h * 0.07), titleX: Math.round((w - A.titleW) / 2),
        subY: Math.round(h * 0.07 + A.titlePx * 1.24),
        menuX: Math.round((w - MENU_W * s) / 2), menuY: Math.round(h * 0.38), itemH: ITEM_H * s, menuW: MENU_W * s,
        barY: Math.round(h * 0.38 + ITEMS.length * ITEM_H * s + 84 * s),
    };
}
function itemAt(A, x, y)
{
    const l = layout(A);
    if (x < l.menuX || x >= l.menuX + l.menuW) return -1;
    const i = Math.floor((y - l.menuY) / l.itemH);
    return i >= 0 && i < ITEMS.length ? i : -1;
}

// ---------------------------------------------------------------- what the game is doing
const app = () => G.HW_APP || null;
const appStarted = () => { const a = app(); return !a || !a.started || a.started(); };
// the line under the menu before the game has been started: what the connection is like
function idleText()
{
    const n = G.HW_NET && G.HW_NET.last, a = app();
    if (!a || !a.online) return 'Press Play to start the game';
    if (!n) return G.HW_NET && G.HW_NET.busy ? 'Press Play  -  checking the connection...' : 'Press Play to start the game';
    if (n.ok) return 'Press Play  -  connected to totaljerkface.com';
    const kept = H5.exists(H5.paths.data + '/web/version.json');
    return kept ? 'No connection: levels need the internet. The copy on this PS4 will play' : 'No connection: the game downloads the first time. Connect the PS4 to the internet';
}
// begin the game (once; again only after it failed)
function beginGame()
{
    L.beginDue = 0;
    const a = app();
    if (!a || !a.begin) return;
    if (a.started && a.started() && !a.failed) return;
    L.startedAt = H5.now();
    L.drawn0 = H5.frameStats ? H5.frameStats()[1] : 0;
    L.loadedSignal = false;
    L.statusDirty = true;
    a.begin();
}
function gameStatus(now)
{
    const a = app();
    const d = J.downloadStats || { pending: 0, bytes: 0, failed: 0 };
    const frames = H5.frameStats ? H5.frameStats()[1] - L.drawn0 : 0;
    if (L.ready) return { ready: true, text: 'Ready' };
    if (L.beginDue) return { ready: false, text: 'Starting the game' };   // (Play was pressed: the game is begun in a moment)
    if (!appStarted()) return { ready: false, idle: true, text: idleText() };
    if (a && a.failed) return { ready: false, failed: true, text: a.failed };
    if (d.pending > 0) return { ready: false, text: 'Downloading the game from totaljerkface.com' + (d.bytes ? ':  ' + mb(d.bytes) : '') };
    const ran = !a || !a.begin ? true : !!a.scriptsRan;   // (the game's scripts have run)
    if (L.loadedSignal || (ran && frames >= READY_FRAMES && now - L.startedAt >= MIN_MS) || (ran && L.startedAt && now - L.startedAt > GIVE_UP_MS)) {
        L.ready = true;
        return { ready: true, text: 'Ready' };
    }
    return { ready: false, text: (a && a.step) || 'Starting the game' };
}

// ---------------------------------------------------------------- the clock the sounds keep
// (time is `now - L.t0`; an event is [at, flag, fn]: `flag` 'intro' ones are dropped when the animation is skipped;
// a fn that returns false is tried again for a while, for a sound that is not built yet)
function at(ms, flag, fn) { L.events.push({ at: ms, flag, fn, tries: 0, done: false }); }
function schedule()
{
    L.events.length = 0;
    const n = A_COUNT();
    if (L.phase === 'intro') {
        // the wheel rolls by for as long as it takes to cross
        // (the set's recording of the wheel's pass, or else the rolling the app makes: wait a little for whichever it is)
        let waited = 0;
        at(0, 'wheel', () => {
            const x = G.HW_SFX;
            if (!x || !x.enabled) return true;
            const which = x.wheelSound();
            if ((!x.loaded() || !which) && ++waited < 30) return false;
            if (which === 'pass') L.rollVoice = x.pass(0.95);
            else if (which === 'roll') L.rollVoice = x.roll(6.5, 0.9);
            return true;
        });
        let k = 0;
        for (let i = 0; i < TITLE.length; i++) {
            if (TITLE[i] === ' ') continue;
            const kk = k++, start = LETTER_START + i * LETTER_STEP;
            for (const [c, force] of CONTACTS) at(start + LETTER_FALL * c, 'intro', () => { const x = G.HW_SFX; if (x && x.enabled) x.land(kk, n, force); return true; });
        }
        at(1750, 'intro', () => { sfx('swish', { vary: 0.03 }); return true; });
        at(LETTER_START + 11 * LETTER_STEP + LETTER_FALL + 30, 'intro', () => { sfx('settle'); return true; });
    }
    if (L.mode === 'menu') scheduleMenu(L.phase === 'intro' ? INTRO_MS - 700 : 0);
    L.events.sort((a, b) => a.at - b.at);
}
const A_COUNT = () => TITLE.replace(/ /g, '').length;
// the items come in one after the other, each with a knock
function scheduleMenu(base)
{
    for (let i = 0; i < ITEMS.length; i++) at(base + 120 + i * 90, 'menu', () => { sfx('tick', { vary: 0.1, gain: 0.8 }); return true; });
}
function fireEvents(now)
{
    const t = now - L.t0;
    for (const e of L.events) {
        if (e.done || e.at > t) continue;
        let ok = true;
        try { ok = e.fn() !== false; } catch (x) { J.reportError(x, 'launcher sound'); }
        if (ok || ++e.tries >= 40) e.done = true;   // (not ready yet: next frame, for a while)
    }
}

// ---------------------------------------------------------------- drawing
function drawScaled(sp, x, y, w, h, a)
{
    N.overlayDraw(sp.id, Math.round(x), Math.round(y), Math.round(w), Math.round(h), 1, 1, 1, a);
}
function backdrop(A, now, a)
{
    const { w, h } = A;
    const t = now - L.t0;
    drawScaled(A.sky, 0, 0, w, h, a);
    // two sheets of stripes, the far one bigger and slower
    const big = 1.7, P2 = A.period * big;
    drawScaled(A.stripes, -((t * 0.02) % P2), -(big - 1) * h * 0.5, A.stripesW * big, A.stripesH * big, a * 0.6);
    drawScaled(A.stripes, -((t * 0.045) % A.period), 0, A.stripesW, A.stripesH, a);
    // specks drifting up through the light
    if (t > 500) {
        const m = ease((t - 500) / 900);
        for (const d of A.motes) {
            const x = wrap(d.x + d.vx * t, w + 40) - 20, y = wrap(d.y + d.vy * t, h * 0.84);
            const tw = 0.6 + 0.4 * Math.sin(t / 900 + d.ph);
            drawScaled(A.dot, x, y, d.size, d.size, a * m * d.a * tw);
        }
    }
    // the ground
    fill(0, A.groundY, w, h - A.groundY, 0.043, 0.086, 0.15, a);
    fill(0, A.groundY, w, Math.max(3, Math.round(6 * A.s)), 1, 0.79, 0.16, a);
    drawScaled(A.vignette, 0, 0, w, h, a);
}
function renderLabels(A)
{
    const { s } = A;
    const W = Math.ceil(MENU_W * s), H = Math.ceil(ITEM_H * s);
    ITEMS.forEach((it, i) => {
        let label = it.label;
        if (it.id === 'quit' && L.confirmQuit) label = 'Quit?  Press again';
        if (it.id === 'play' && L.wantPlay) label = L.ready ? 'Starting...' : 'Loading...   Back to cancel';
        for (const [sp, ink, sub] of [[A.items[i].light, '#ffffff', 'rgba(255, 255, 255, 0.5)'], [A.items[i].dark, '#17171c', 'rgba(23, 23, 28, 0.65)']]) {
            const ctx = sp.begin(W, H);
            ctx.textBaseline = 'middle';
            ctx.fillStyle = ink;
            ctx.font = F(34 * s, true);
            ctx.textAlign = 'center';
            ctx.fillText(label, W / 2, H / 2 + 1);
            if (it.id === 'account') {
                const name = S.get('account.username');
                ctx.font = F(20 * s, false);
                ctx.textAlign = 'right';
                ctx.fillStyle = sub;
                ctx.fillText(name ? (name.length > 14 ? name.slice(0, 13) + '...' : name) : 'not set', W - 26 * s, H / 2 + 1);
            }
            sp.commit();
        }
    });
    L.labelsDirty = false;
}
function renderStatus(A, text)
{
    const ctx = A.status.begin(Math.ceil(900 * A.s), Math.ceil(40 * A.s));
    ctx.font = F(24 * A.s, false);
    // a long line is made smaller to fit, not cut
    const tw = ctx.measureText(text).width, room = ctx.canvas.width * 0.98;
    if (tw > room) ctx.font = F(Math.max(12, 24 * A.s * room / tw), false);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = L.ready ? '#7ee6a0' : L.failedNow ? '#ff9a94' : 'rgba(255, 255, 255, 0.82)';
    ctx.fillText(text, ctx.canvas.width / 2, 20 * A.s);
    A.status.commit();
}
function renderHints(A)
{
    const { s } = A;
    const kbm = ui.nav.device === 'kbm';
    const list = kbm ? [['Up/Down', 'Move'], ['Enter', 'Select'], ['F2', 'Settings']]
        : [['D-pad', 'Move'], ['Cross', 'Select']];
    const ctx = A.hints.begin(Math.ceil(900 * s), Math.ceil(44 * s));
    ctx.textBaseline = 'middle';
    // (measured first, to centre)
    ctx.font = F(20 * s, true);
    const wid = list.map(([k, t]) => ctx.measureText(k).width + 24 * s + ctx.measureText(' ' + t).width + 34 * s);
    let x = (ctx.canvas.width - wid.reduce((a, b) => a + b, 0) + 34 * s) / 2;
    list.forEach(([k, t], i) => {
        ctx.font = F(20 * s, true);
        const kw = ctx.measureText(k).width + 24 * s;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.beginPath(); ctx.roundRect(x, 6 * s, kw, 32 * s, 9 * s); ctx.fill();
        ctx.fillStyle = '#f0f0f0'; ctx.textAlign = 'left';
        ctx.fillText(k, x + 12 * s, 23 * s);
        ctx.font = F(20 * s, false);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.fillText(' ' + t, x + kw, 23 * s);
        x += wid[i];
    });
    A.hints.commit();
}
function renderTip(A)
{
    const ctx = A.tipSprite.begin(Math.ceil(1100 * A.s), Math.ceil(36 * A.s));
    ctx.font = F(21 * A.s, false);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillText('Tip:  ' + TIPS[L.tip % TIPS.length], ctx.canvas.width / 2, 18 * A.s);
    A.tipSprite.commit();
}

// the title: each letter falls, squashes on each landing (more for a harder one), then sits and bobs; now and then
// a glint runs along it
function drawTitle(A, l, now, alpha)
{
    const t = now - L.t0;
    const intro = L.phase === 'intro' ? t : 1e6;
    let x = l.titleX, k = 0;
    const settled = ease((intro - (LETTER_START + 11 * LETTER_STEP + LETTER_FALL)) / 700);
    const sweep = ((t % 5600) / 5600) * (TITLE.length + 6) - 3;
    for (let i = 0; i < A.letters.length; i++) {
        const E = A.letters[i];
        if (!E.sp) { x += E.adv; continue; }
        const start = LETTER_START + i * LETTER_STEP, p = (intro - start) / LETTER_FALL;
        if (p > 0) {
            const fall = (1 - bounce(p)) * (A.h * 0.55);
            let sq = 0;
            if (intro < 1e5) for (const [c, force] of CONTACTS) { const dt = intro - (start + LETTER_FALL * c); if (dt >= 0 && dt < 170) sq += force * Math.pow(1 - dt / 170, 2); }
            const bob = Math.sin(now / 650 + k * 0.55) * 3.5 * A.s * settled;
            const sx = 1 + 0.12 * sq, sy = 1 - 0.17 * sq;
            // (the squash is about the letter's foot: its bottom edge stays on the ground)
            const cy = l.titleY + A.titlePx / 2 + bob - fall, foot = cy + A.titlePx * 0.36, up = E.H / 2 + A.titlePx * 0.36;
            const dw = E.W * sx, dh = E.H * sy, dx = x + E.adv / 2 - dw / 2, dy = foot - up * sy;
            const a = alpha * clamp(p * 6, 0, 1);
            drawScaled(E.sp, dx, dy, dw, dh, a);
            if (settled > 0) {
                const d = Math.abs(k - sweep), gl = Math.max(0, 1 - d / 2.4);
                if (gl > 0.02) drawScaled(E.gl, dx, dy, dw, dh, a * 0.55 * gl * gl * settled);
            }
        }
        x += E.adv;
        k++;
    }
}

function drawScene(now, w, h, alpha)
{
    const A = assets(w, h);
    const l = layout(A);
    const t = now - L.t0;
    if (t < 0) { fill(0, 0, w, h, 0, 0, 0, alpha); return A; }   // (a beat of black while the first sounds are made)
    const dt = Math.min(0.05, Math.max(0.001, (now - (L.lastFrame || now)) / 1000));
    L.lastFrame = now;
    backdrop(A, now, alpha * ease(t / 600));
    fireEvents(now);

    // the wheel rolls along the ground, left to right, and again: a little jolt now and then, and its shadow
    const ws = A.wheelSize, travel = w + ws * 2;
    const roll = (t * 0.32 * A.s) % travel;
    const jolt = Math.pow(Math.abs(Math.sin(roll / (ws * 0.55))), 6) * 5 * A.s;
    const wx = roll - ws, wy = A.groundY - ws + ws * 0.06 - jolt;
    const turns = (roll / (ws / 2)) / (Math.PI / 2);    // quarter turns made
    const frame = wrap(Math.floor(turns * 12), 12);
    if (t > 500) {
        const a = alpha * ease((t - 500) / 400);
        drawScaled(A.shadow, wx - ws * 0.05, A.groundY - 7 * A.s, ws * 1.1, 18 * A.s, a * (0.9 - jolt / (9 * A.s)));
        drawScaled(A.wheels[frame], wx, wy, ws, ws, a);
    }

    drawTitle(A, l, now, alpha);

    // the subtitle: up from a little below
    const sp = ease(((L.phase === 'intro' ? t : 1e6) - 1750) / 600);
    if (sp > 0) drawScaled(A.sub, (w - A.sub.w) / 2, l.subY + (1 - sp) * 22 * A.s, A.sub.w, A.sub.h, alpha * sp);

    // the menu
    const m = ease((now - L.menuAt) / 600);
    if (L.mode === 'menu' && now >= L.menuAt) {
        if (L.labelsDirty) renderLabels(A);
        // the highlight is a spring, so it overshoots a little and settles; each item's own light/dark follows it
        const target = l.menuY + L.sel * l.itemH + 7 * A.s;
        const P = L.pill;
        if (!P.init) { P.init = true; P.y = target; P.v = 0; }
        for (let k = 0; k < 2; k++) { const acc = -420 * (P.y - target) - 26 * P.v; P.v += acc * dt / 2; P.y += P.v * dt / 2; }
        const press = Math.max(0, 1 - (now - L.press) / 170);
        for (let i = 0; i < ITEMS.length; i++) L.selAmt[i] += ((i === L.sel ? 1 : 0) - L.selAmt[i]) * Math.min(1, dt / 0.09);
        const ph = (ITEM_H - 14) * A.s;
        const pa = alpha * ease((now - (L.menuAt + L.sel * 90)) / 420);
        drawScaled(A.pill, l.menuX - (press * 0.03 * l.menuW) / 2, P.y - press * ph * 0.04, l.menuW * (1 + press * 0.03), ph * (1 - press * 0.08), pa);
        for (let i = 0; i < ITEMS.length; i++) {
            const p = ease((now - (L.menuAt + i * 90)) / 420);
            if (p <= 0) continue;
            const off = (1 - back(p)) * 130 * A.s + L.selAmt[i] * 8 * A.s, y = l.menuY + i * l.itemH;
            const a = L.selAmt[i];
            if (a < 0.99) drawScaled(A.items[i].light, l.menuX + off, y, A.items[i].light.w, A.items[i].light.h, alpha * p * (1 - a));
            if (a > 0.01) drawScaled(A.items[i].dark, l.menuX + off, y, A.items[i].dark.w, A.items[i].dark.h, alpha * p * a);
        }
        const bobx = Math.sin(now / 230) * 5 * A.s;
        drawScaled(A.arrow, l.menuX - 46 * A.s + bobx, P.y + ph / 2 - A.arrow.h / 2, A.arrow.w, A.arrow.h, pa * 0.95);
    }
    // status
    const st = gameStatus(now);
    const text = L.wantPlay && !st.ready && !st.failed && !st.idle ? st.text + '...' : st.text;
    L.failedNow = !!st.failed;
    if (text !== L.status || L.statusDirty) { L.status = text; L.statusDirty = false; renderStatus(A, text); }
    const barW = 420 * A.s, bx = (w - barW) / 2, by = L.mode === 'menu' ? l.barY : Math.round(h * 0.62);
    drawScaled(A.status, (w - A.status.w) / 2, by - 44 * A.s, A.status.w, A.status.h, alpha * m);
    fill(bx, by, barW, 6 * A.s, 1, 1, 1, 0.16 * alpha * m);
    if (st.ready) fill(bx, by, barW, 6 * A.s, 0.49, 0.9, 0.63, alpha * m);
    else if (st.failed) fill(bx, by, barW, 6 * A.s, 0.95, 0.38, 0.35, alpha * m);
    else if (st.idle) { /* waiting for Play: the bar stays empty */ }
    else {
        const chunk = barW * 0.3, cx = bx - chunk + ((now / 1100) % 1) * (barW + chunk);
        const x0 = Math.max(bx, cx), x1 = Math.min(bx + barW, cx + chunk);
        if (x1 > x0) fill(x0, by, x1 - x0, 6 * A.s, 1, 0.79, 0.16, alpha * m);
    }
    if (L.mode === 'menu') {
        const key = ui.nav.device + '|' + A.w;
        if (key !== L.hintsKey) { L.hintsKey = key; renderHints(A); }
        drawScaled(A.hints, (w - A.hints.w) / 2, h - 118 * A.s, A.hints.w, A.hints.h, alpha * m);
    }
    if (L.phase === 'intro') drawScaled(A.skip, (w - A.skip.w) / 2, h - 118 * A.s, A.skip.w, A.skip.h, alpha * ease((t - 1200) / 500));
    // a tip, fading in and out
    if (now - L.tipAt > 7000) { if (L.tipAt) L.tip++; L.tipAt = now; renderTip(A); }
    const tp = (now - L.tipAt) / 7000, tf = Math.min(ease(tp * 7000 / 450), ease((1 - tp) * 7000 / 450));
    drawScaled(A.tipSprite, (w - A.tipSprite.w) / 2, h - 74 * A.s, A.tipSprite.w, A.tipSprite.h, alpha * m * tf);
    drawScaled(A.ver, 30 * A.s, h - 56 * A.s, A.ver.w, A.ver.h, alpha * m);
    drawScaled(A.corner, w - A.corner.w - 30 * A.s, h - 56 * A.s, A.corner.w, A.corner.h, alpha * m);
    return A;
}

// ---------------------------------------------------------------- the flow
function skip(now)
{
    if (L.phase !== 'intro') return;
    L.phase = 'menu';   // (the title is where it lands; the menu comes in from now if it has not begun to)
    const auto = now - L.t0 >= INTRO_MS;
    L.menuAt = Math.min(L.menuAt, now);
    if (!auto) {
        // the landings still to come are not played; the menu's knocks start from now
        L.events = L.events.filter(e => e.done || (e.flag !== 'intro' && e.flag !== 'menu'));
        if (L.mode === 'menu') scheduleMenu(now - L.t0);
    }
    if (L.mode === 'intro') { L.wantPlay = true; L.wantAt = now; L.beginDue = now + BEGIN_DELAY_MS; }
}
function leave(now)
{
    if (L.phase === 'leaving') return;
    L.phase = 'leaving';
    L.leaveAt = now;
    if (L.rollVoice) { L.rollVoice.fadeOut(0.3); L.rollVoice = null; }
    sfx('go');
    H5.log(1, 'launcher: play (' + (L.ready ? 'the game is ready' : 'the game is not ready yet') + ')');
}
function play(now)
{
    if (L.ready) { leave(now); return; }
    if (L.wantPlay) { sfx('denied'); return; }   // (it is still starting: the player does not go in before the game is there)
    L.wantPlay = true;
    L.wantAt = now;
    L.beginDue = now + BEGIN_DELAY_MS;
    L.labelsDirty = true;
    sfx('accept');
}
function run(id, now)
{
    const dev = ui.nav.device === 'kbm' && K && K.keyboard ? 'kbm' : 'pad';
    if (id !== 'quit') L.confirmQuit = false;
    L.press = now;
    if (id === 'play') play(now);
    else if (id === 'settings') { sfx('accept'); G.HW_SETTINGS_UI.open(); }
    else if (id === 'controls') { sfx('accept'); G.HW_SETTINGS_UI.open(dev); }
    else if (id === 'account') { sfx('accept'); G.HW_SETTINGS_UI.open('account'); }
    else if (id === 'quit') {
        if (!L.confirmQuit) { L.confirmQuit = true; L.labelsDirty = true; sfx('denied'); return; }
        H5.log(1, 'launcher: quit');
        J.flushStorage && J.flushStorage();
        H5.exit(0);
    }
}

function input(nav, now)
{
    if (L.phase === 'leaving') return;
    // once, a little after the first frames: is there a connection? (shown under the menu)
    if (L.boot && !L.netTried && G.HW_NET && H5.frameStats && H5.frameStats()[1] - L.drawn0 >= NET_TEST_FRAMES) {
        L.netTried = true;
        if (!appStarted()) G.HW_NET.test(() => { L.statusDirty = true; });
    }
    if (L.beginDue && now >= L.beginDue) beginGame();
    if (L.phase === 'intro' && now - L.t0 >= INTRO_MS) skip(now);
    if (L.phase === 'intro') {
        const any = nav.accept || nav.back || nav.padPressed || nav.mouse.clicked || nav.keys.some(e => e.down);
        if (any && now - L.t0 > 250) { sfx('tick'); skip(now); }
        return;
    }
    // the game came up while the animation was the only thing to wait for
    const st = gameStatus(now);
    if (L.wantPlay && st.ready) { leave(now); return; }
    if (L.wantPlay && st.failed) {
        // it did not come up: back to the menu, with the reason on the screen, and Play tries again
        L.wantPlay = false;
        L.beginDue = 0;
        L.labelsDirty = true;
        if (L.mode === 'intro') L.mode = 'menu';
        sfx('denied');
    }
    if (L.mode === 'intro') return;
    const A = L.a;
    const m = nav.mouse;
    const moveTo = i => { if (i === L.sel) return; L.sel = i; L.confirmQuit = false; L.labelsDirty = true; sfx('move', { vary: 0.06 }); };
    if (nav.step === 0 || nav.step === 1) moveTo(wrap(L.sel + (nav.step === 0 ? -1 : 1), ITEMS.length));
    if (nav.scroll) moveTo(wrap(L.sel + nav.scroll, ITEMS.length));
    if (m.active && A) {
        const i = itemAt(A, m.x, m.y);
        if (m.moved && i >= 0) moveTo(i);
        if (m.clicked && i >= 0) { moveTo(i); run(ITEMS[i].id, now); return; }
    }
    if (nav.accept) run(ITEMS[L.sel].id, now);
    if (nav.back && L.wantPlay) { L.wantPlay = false; L.beginDue = 0; L.labelsDirty = true; sfx('back'); }
    else if (nav.back && L.confirmQuit) { L.confirmQuit = false; L.labelsDirty = true; sfx('back'); }
}

function draw(now, w, h)
{
    if (L.phase === 'leaving') {
        const p = (now - L.leaveAt) / LEAVE_MS;
        if (p >= 1) { ui.closeScreen(screen); return; }
        drawScene(now, w, h, 1 - ease(p));
        return;
    }
    drawScene(now, w, h, 1);
}

const screen = {
    name: 'launcher',
    pause: false,
    open() { L.active = true; L.labelsDirty = true; L.statusDirty = true; },
    close(replacing) {
        if (replacing) return;   // (the settings are over it: it comes back)
        L.active = false;
        if (L.rollVoice) { L.rollVoice.fadeOut(0.2); L.rollVoice = null; }
        if (ui.toast) ui.toast('Hold the touch pad, or press F1, for the quick menu', 5000);
    },
    // the picture under the settings screen
    drawBackdrop(now, w, h) { const A = assets(w, h); backdrop(A, now, 1); },
    input,
    draw,
};

// `opts.intro`: play the animation (again); `opts.boot`: the game has only just started (so "ready" is waited for)
function show(opts = {})
{
    const mode = S.get('launcher.mode');
    if (mode === 'off' && opts.boot) return false;
    L.mode = mode === 'intro' && !opts.forceMenu ? 'intro' : 'menu';
    L.boot = !!opts.boot;
    // booting: a beat of black first, while the first sounds are made
    L.t0 = H5.now() + (L.boot ? 150 : 0);
    L.phase = opts.intro === false ? 'menu' : 'intro';
    L.menuAt = L.phase === 'menu' ? L.t0 : L.t0 + INTRO_MS - 700;
    L.wantPlay = false;
    L.beginDue = 0;
    L.startedAt = 0;
    L.netTried = !L.boot;
    L.confirmQuit = false;
    L.sel = 0;
    L.status = '';
    L.statusDirty = true;
    L.labelsDirty = true;
    L.tip = 0;
    L.tipAt = 0;
    L.press = -1e9;
    L.lastFrame = 0;
    L.pill.init = false;
    L.selAmt.fill(0);
    if (L.rollVoice) { L.rollVoice.fadeOut(0.1); L.rollVoice = null; }
    schedule();
    // booting: the game is judged by what it does from now. Later (the animation again): it is there
    L.ready = !L.boot;
    L.drawn0 = H5.frameStats ? H5.frameStats()[1] : 0;
    if (ui.modal !== screen) ui.openScreen(screen);
    H5.log(1, 'launcher: shown (' + L.mode + (L.boot ? ', start' : '') + ')');
    return true;
}

// the game's own "I have loaded" is the surest sign there is
if (G.hwNative && typeof G.hwNative.loaded === 'function') {
    const loaded = G.hwNative.loaded;
    G.hwNative.loaded = function () { L.loadedSignal = true; return loaded.apply(this, arguments); };
}

// the first frame: open it (before then there is nothing to draw on)
let started = false;
// returns true when the launcher takes over (the game is then started from Play), false when it is off
let takesOver = false;
function start()
{
    if (started) return takesOver;
    started = true;
    if (G.HW_SFX) G.HW_SFX.warm();   // (the sounds are made over the first frames)
    if (S.get('launcher.mode') === 'off') { H5.log(1, 'launcher: off'); return false; }
    takesOver = true;
    let done = false;
    J.beforeFrame.push(() => {
        if (done) return;
        done = true;
        show({ boot: true });
    });
    return true;
}

G.HW_LAUNCHER = { start, show, state: L, screen };

})(globalThis.__h5);
