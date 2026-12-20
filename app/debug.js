// Happy Wheels on h5: the debug readouts (settings screen > Debug, F3): what the controller, keyboard and mouse are
// doing, how long the frames take, and what picture size the game is drawing at. All drawn by the runtime over the
// game (js/overlay.js's `ui.hud`): nothing here touches the game.
//
// The log line for pressed inputs (Debug > Log input) never prints a key while a text field has the keyboard, so
// that what is typed (a password) cannot end up in the log; and it only ever prints names, never characters.
(function (H5) {
'use strict';
const G = globalThis;
const J = H5.js;
const ui = J.ui;
const K = J.kbm;
const S = G.HW_SETTINGS;
const raw = H5.padState;

const BUTTONS = ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Touch', 'Options', 'L3', 'R3', 'Up', 'Down', 'Left', 'Right'];
const SAMPLES = 240;
const frames = new Float32Array(SAMPLES);
let frameAt = 0, frameCount = 0, last = 0;

function typingNow()
{
    try { return !!ui.typing || !!(J.document && J.TextControl && J.document._active instanceof J.TextControl); } catch (e) { return false; }
}

// ---------------------------------------------------------------- the log of inputs pressed
let prevPad = 0;
J.beforeFrame.push(() => {
    if (!S.get('debug.logInput')) { prevPad = 0; return; }
    let pad = 0;
    if (raw[0] > 0) for (let i = 0; i < 16; i++) if (raw[2 + i] > 0.5) pad |= 1 << i;
    for (let i = 0; i < 16; i++) if (((pad & ~prevPad) >> i) & 1) H5.log(1, 'debug: pad ' + BUTTONS[i] + ' down');
    prevPad = pad;
    if (!K) return;
    const hidden = typingNow();
    for (const e of K.frameEvents) {
        if (!e.down) continue;
        H5.log(1, hidden ? 'debug: key down (not shown: a text field has the keyboard)' : 'debug: key ' + e.code + ' down');
    }
    const m = K.mouse;
    for (let i = 0; i < 5; i++) if ((m.pressed >> i) & 1) H5.log(1, 'debug: mouse button ' + i + ' down');
});

// ---------------------------------------------------------------- the readouts
function panel(sprite, w, h)
{
    const ctx = sprite.begin(w, h);
    ctx.fillStyle = 'rgba(12, 12, 18, 0.82)';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 12);
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    return ctx;
}
const info = { sprite: new ui.Sprite(), at: 0 };
const graph = { sprite: new ui.Sprite(), at: 0 };
const viewer = { sprite: new ui.Sprite(), at: 0 };

function canvasInfo()
{
    try {
        const c = G.document.querySelector('canvas');
        if (c) return { w: c.width, h: c.height, cw: c.clientWidth || 0, ch: c.clientHeight || 0 };
    } catch (e) { }
    return null;
}

function drawInfo(now)
{
    const [sw, sh] = ui.screenSize();
    const c = canvasInfo();
    const stats = H5.frameStats ? H5.frameStats() : [0, 0, 0];
    const want = S.get('video.renderScale');
    const lines = [
        'Screen  ' + sw + ' x ' + sh,
        c ? 'Game canvas  ' + c.w + ' x ' + c.h + (c.cw ? '  (shown ' + c.cw + ' x ' + c.ch + ')' : '') : 'Game canvas  not found',
        'Render scale  ' + S.bootRenderScale + 'x' + (want !== S.bootRenderScale ? '  (' + want + 'x after a restart)' : ''),
        'devicePixelRatio  ' + G.devicePixelRatio,
        'Frames  ' + Math.round(stats[0]) + ' shown, ' + Math.round(stats[1]) + ' drawn by the game',
    ];
    const ctx = panel(info.sprite, 520, 26 + lines.length * 28);
    ctx.font = ui.font(20, false);
    ctx.fillStyle = '#e8e8e8';
    lines.forEach((l, i) => ctx.fillText(l, 18, 26 + i * 28));
    info.sprite.commit();
}

function drawGraph(now)
{
    let sum = 0, worst = 0;
    for (let i = 0; i < SAMPLES; i++) { sum += frames[i]; if (frames[i] > worst) worst = frames[i]; }
    const avg = sum / Math.min(SAMPLES, Math.max(1, frameCount));
    const W = 520, H = 170, top = 46, gh = H - top - 12, max = 50;
    const ctx = panel(graph.sprite, W, H);
    ctx.font = ui.font(20, false);
    ctx.fillStyle = '#e8e8e8';
    ctx.fillText('Frame time  ' + avg.toFixed(1) + ' ms avg  (' + (avg > 0 ? Math.round(1000 / avg) : 0) + ' fps), worst ' + worst.toFixed(0) + ' ms', 18, 24);
    for (const [ms, col] of [[16.7, 'rgba(120, 220, 140, 0.45)'], [33.3, 'rgba(255, 190, 70, 0.45)']]) {
        const y = top + gh - ms / max * gh;
        ctx.fillStyle = col;
        ctx.fillRect(14, y, W - 28, 1);
    }
    const bw = (W - 28) / SAMPLES;
    for (let i = 0; i < SAMPLES; i++) {
        const v = frames[(frameAt + i) % SAMPLES];
        if (!v) continue;
        const bh = Math.min(max, v) / max * gh;
        ctx.fillStyle = v < 18 ? '#78dc8c' : v < 34 ? '#ffbe46' : '#ff6a5a';
        ctx.fillRect(14 + i * bw, top + gh - bh, Math.max(1, bw - 0.5), bh);
    }
    graph.sprite.commit();
}

function drawViewer(now)
{
    const W = 520, H = 330;
    const ctx = panel(viewer.sprite, W, H);
    const on = raw[0] > 0;
    ctx.font = ui.font(20, true);
    ctx.fillStyle = '#ffc928';
    ctx.fillText('Controller  ' + (on ? 'connected' : 'not connected'), 18, 24);
    const btn = i => on && raw[2 + i] > 0.5;
    const dot = (x, y, r, lit, label) => {
        ctx.fillStyle = lit ? '#ffc928' : 'rgba(255, 255, 255, 0.16)';
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        if (label) {
            ctx.fillStyle = lit ? '#17171c' : 'rgba(255, 255, 255, 0.6)';
            ctx.font = ui.font(14, true);
            ctx.textAlign = 'center';
            ctx.fillText(label, x, y + 1);
            ctx.textAlign = 'left';
        }
    };
    // shoulders and triggers: L2 R2 are bars with their value
    const bar = (x, i, label) => {
        const v = on ? raw[2 + i] : 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(x, 54, 120, 14);
        ctx.fillStyle = '#ffc928';
        ctx.fillRect(x, 54, 120 * Math.min(1, v), 14);
        ctx.fillStyle = '#e8e8e8';
        ctx.font = ui.font(14, false);
        ctx.fillText(label + ' ' + v.toFixed(2), x + 4, 46);
    };
    bar(30, 6, 'L2'); bar(370, 7, 'R2');
    dot(60, 88, 11, btn(4), 'L1'); dot(460, 88, 11, btn(5), 'R1');
    // d-pad and face buttons
    dot(90, 130, 12, btn(12), 'U'); dot(90, 178, 12, btn(13), 'D'); dot(66, 154, 12, btn(14), 'L'); dot(114, 154, 12, btn(15), 'R');
    dot(430, 130, 12, btn(3), 'T'); dot(430, 178, 12, btn(0), 'X'); dot(406, 154, 12, btn(2), 'S'); dot(454, 154, 12, btn(1), 'O');
    dot(210, 112, 10, btn(8), 'P'); dot(310, 112, 10, btn(9), 'Op');
    // sticks
    const stick = (cx, cy, ax, ay, pressed, label) => {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, 34, 0, Math.PI * 2); ctx.stroke();
        const x = on ? raw[19 + ax] : 0, y = on ? raw[19 + ay] : 0;
        dot(cx + x * 26, cy + y * 26, 10, pressed);
        ctx.fillStyle = '#e8e8e8'; ctx.font = ui.font(14, false);
        ctx.textAlign = 'center'; ctx.fillText(label + ' ' + x.toFixed(2) + ', ' + y.toFixed(2), cx, cy + 52); ctx.textAlign = 'left';
    };
    stick(200, 190, 0, 1, btn(10), 'L');
    stick(320, 190, 2, 3, btn(11), 'R');
    // keyboard and mouse
    ctx.fillStyle = '#ffc928'; ctx.font = ui.font(20, true);
    ctx.fillText('Keyboard  ' + (K && K.keyboard ? 'connected' : 'none') + '    Mouse  ' + (K && K.mouseDevice ? 'connected' : 'none'), 18, 262);
    ctx.fillStyle = '#e8e8e8'; ctx.font = ui.font(18, false);
    const keys = K ? Array.from(K.down) : [];
    // (what is held, never what is typed: hidden while a text field has the keyboard)
    const held = typingNow() ? 'hidden while typing' : keys.length ? keys.map(c => K.label(c)).join('  ') : '-';
    ctx.fillText('Keys  ' + (held.length > 56 ? held.slice(0, 55) + '...' : held), 18, 290);
    const m = K ? K.mouse : null;
    const mb = m ? [0, 1, 2, 3, 4].filter(i => (m.buttons >> i) & 1).map(i => K.label('Mouse' + i)).join(', ') : '';
    ctx.fillText('Mouse  ' + (mb || '-') + '   move ' + (m ? m.dx + ', ' + m.dy : '0, 0') + '   wheel ' + (m ? m.wheel : 0), 18, 316);
    viewer.sprite.commit();
}

ui.hud.push((now, w, h) => {
    const wantInfo = S.get('debug.resolutionInfo'), wantGraph = S.get('debug.frameGraph'), wantViewer = S.get('debug.inputViewer');
    if (last) {
        const dt = now - last;
        if (dt > 0 && dt < 1000) { frames[frameAt] = dt; frameAt = (frameAt + 1) % SAMPLES; frameCount++; }
    }
    last = now;
    if (!wantInfo && !wantGraph && !wantViewer) return;
    // the readouts stack down the right side
    let y = 30;
    const x0 = w - 520 - 30;
    if (wantInfo) {
        if (now - info.at > 500) { info.at = now; drawInfo(now); }
        info.sprite.draw(x0, y, 1);
        y += info.sprite.h + 10;
    }
    if (wantGraph) {
        if (now - graph.at > 250) { graph.at = now; drawGraph(now); }
        graph.sprite.draw(x0, y, 1);
        y += graph.sprite.h + 10;
    }
    if (wantViewer) {
        if (now - viewer.at > 50) { viewer.at = now; drawViewer(now); }
        viewer.sprite.draw(x0, y, 1);
    }
});

// ---------------------------------------------------------------- F3 and the settings screen's tools
const KEYS = ['debug.inputViewer', 'debug.frameGraph', 'debug.resolutionInfo'];
function toggleAll()
{
    const anyOn = KEYS.some(k => S.get(k));
    for (const k of KEYS) S.set(k, !anyOn);
    if (ui.toast) ui.toast('Debug readouts ' + (anyOn ? 'off' : 'on'), 1500);
}
ui.hotkeys.F3 = toggleAll;

// a snapshot of the state in the log: what to send along with a bug report. (No password, and the account's name
// only as present or not.)
function snapshot()
{
    const [sw, sh] = ui.screenSize();
    const c = canvasInfo();
    const stats = H5.frameStats ? H5.frameStats() : [0, 0, 0];
    const d = S.data;
    H5.log(1, 'debug: snapshot: screen ' + sw + 'x' + sh + ', canvas ' + (c ? c.w + 'x' + c.h : '?') + ', render scale ' + S.bootRenderScale + 'x (saved ' + d.video.renderScale + 'x), dpr ' + G.devicePixelRatio);
    H5.log(1, 'debug: snapshot: frames ' + Math.round(stats[0]) + ' shown, ' + Math.round(stats[1]) + ' drawn, ' + Math.round(stats[2]) + ' ms of work');
    H5.log(1, 'debug: snapshot: controller ' + (raw[0] > 0 ? 'on' : 'off') + ', keyboard ' + (K && K.keyboard ? 'on' : 'off') + ', mouse ' + (K && K.mouseDevice ? 'on' : 'off'));
    H5.log(1, 'debug: snapshot: controller lean ' + d.controller.leanThreshold + ', trigger ' + d.controller.triggerThreshold + ', mouse x' + d.keyboard.mouseSensitivity + ', typing direct ' + d.keyboard.typeDirect);
    H5.log(1, 'debug: snapshot: account ' + (d.account.username ? 'name set' : 'no name') + ', password ' + (S.getPassword() ? 'set' : 'not set') + ', saved to file ' + d.account.savePassword);
    let sum = 0, worst = 0, n = Math.min(SAMPLES, frameCount);
    for (let i = 0; i < SAMPLES; i++) { sum += frames[i]; if (frames[i] > worst) worst = frames[i]; }
    if (n) H5.log(1, 'debug: snapshot: last ' + n + ' frames: ' + (sum / n).toFixed(1) + ' ms average, worst ' + worst.toFixed(0) + ' ms');
    if (ui.toast) ui.toast('State written to the log', 2000);
}

G.HW_DEBUG = { toggleAll, snapshot, frames, get frameCount() { return frameCount; } };

})(globalThis.__h5);
