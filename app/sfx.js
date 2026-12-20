// Happy Wheels on h5: the port's own sounds (the launcher, the menus). The game's sound is the game's: this is what
// the launcher and the settings screen add to it.
//
// No sound files are shipped. Each sound is built here, once, from a small physical model, as a buffer for the
// runtime's Web Audio (js/webaudio.js: buffer sources, gains, stereo pans; no oscillators or filters of its own,
// so the filtering is done below, on the samples):
//   - a thud or a knock is a handful of damped resonances (the ring of a block of wood or plastic: partials that
//     are not whole multiples of each other, each dying at its own rate), a short body thump that falls in pitch,
//     a few milliseconds of noise for the contact, and a little room around it;
//   - a rolling tyre is low brown noise, a tread pattern slapping at a steady beat, and one lump a turn;
//   - the air of a swish is noise through a band that moves.
// Each playing varies a little (pitch by a few percent, which one of a few blocks), so a row of them is not a
// machine gun. The launcher plays the thuds on the very frames the letters land.
//
// Your own sounds: drop `<name>.ogg` or `<name>.mp3` in the `sounds` folder of the app's data folder
// and it replaces the built one (names: land1 land2 land3 settle roll swish tick move accept back tab on off denied go).
//
// Settings > Interface > Sound: volume, menu sounds, start-up sound. Sounds are built a few at a time over the first
// frames, so nothing is held up; one asked for before it exists is skipped.
(function (H5) {
'use strict';
const G = globalThis;
const J = H5.js;
const S = G.HW_SETTINGS;
const AC = G.AudioContext;
const none = { enabled: false, play() { return null; }, roll() { return null; }, warm() {}, ready: () => false };
if (!AC || !H5.audio) { G.HW_SFX = none; return; }

let ctx = null, master = null;
function ensure()
{
    if (ctx) return ctx;
    try {
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = S.get('audio.volume');
        master.connect(ctx.destination);
    } catch (e) { H5.log(1, 'sfx: no audio: ' + e); ctx = null; }
    return ctx;
}
S.onChange(path => {
    if (master && (path === 'audio.volume' || path === '*')) master.gain.value = S.get('audio.volume');
    if (path === 'audio.soundSet' || path === '*') { if (G.HW_SFX && G.HW_SFX.useSet) G.HW_SFX.useSet(S.get('audio.soundSet')); }
});

// ---------------------------------------------------------------- building blocks (on Float32Arrays)
function rng(seed)
{
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const noise = (rnd, n) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = rnd() * 2 - 1; return o; };

// a biquad (the usual cookbook ones) that keeps its state between calls, so a band can move
class Biquad {
    constructor(R) { this.R = R; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.b0 = 1; this.b1 = this.b2 = this.a1 = this.a2 = 0; }
    set(type, f, q) {
        const w = 2 * Math.PI * Math.min(f, this.R * 0.45) / this.R, c = Math.cos(w), al = Math.sin(w) / (2 * q);
        let b0, b1, b2;
        if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; }
        else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; }
        else { b0 = al; b1 = 0; b2 = -al; }   // 'bp' (constant peak gain)
        const a0 = 1 + al;
        this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0;
        return this;
    }
    run(x, from = 0, to = x.length) {
        let { x1, x2, y1, y2 } = this;
        const { b0, b1, b2, a1, a2 } = this;
        for (let i = from; i < to; i++) {
            const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
            x2 = x1; x1 = v; y2 = y1; y1 = y;
            x[i] = y;
        }
        this.x1 = x1; this.x2 = x2; this.y1 = y1; this.y2 = y2;
        return x;
    }
}
const filt = (x, type, f, q, R) => new Biquad(R).set(type, f, q).run(x);
// a filter over something that repeats (a loop): run it over two turns and keep the second, so the join is clean
function filtLoop(x, type, f, q, R)
{
    const n = x.length, two = new Float32Array(n * 2);
    two.set(x);
    two.set(x, n);
    new Biquad(R).set(type, f, q).run(two);
    x.set(two.subarray(n));
    return x;
}
// a decaying resonance, added into `out` from time t0
function ring(out, R, t0, f, amp, tau, phase = 0)
{
    const s = Math.floor(t0 * R), w = 2 * Math.PI * f / R, n = out.length;
    const end = Math.min(n, s + Math.floor(tau * 9 * R));
    const k = Math.exp(-1 / (tau * R));
    let e = amp;
    for (let i = s; i < end; i++) { out[i] += e * Math.sin(w * (i - s) + phase); e *= k; }
}
// a sine whose pitch falls from f0 to f1 (exponentially, over `glide` seconds), dying with `tau`
function thump(out, R, t0, f0, f1, glide, amp, tau)
{
    const s = Math.floor(t0 * R), n = out.length, end = Math.min(n, s + Math.floor(tau * 8 * R));
    let ph = 0, e = amp;
    const k = Math.exp(-1 / (tau * R));
    for (let i = s; i < end; i++) {
        const t = (i - s) / R, f = f1 + (f0 - f1) * Math.exp(-t / (glide / 4));
        ph += 2 * Math.PI * f / R;
        out[i] += e * Math.sin(ph);
        e *= k;
    }
}
// a burst of noise, through one filter, dying with `tau`
function burst(out, R, t0, dur, amp, tau, type, f, q, rnd)
{
    const s = Math.floor(t0 * R), n = Math.max(1, Math.floor(dur * R));
    const x = filt(noise(rnd, n), type, f, q, R);
    for (let i = 0; i < n && s + i < out.length; i++) out[s + i] += amp * x[i] * Math.exp(-i / (tau * R));
}
// a little room: a few early reflections, each duller than the last
function room(x, R, tail, wet = 1)
{
    const out = new Float32Array(x.length + Math.floor(tail * R));
    out.set(x);
    const taps = [[0.0113, 0.2], [0.0171, 0.15], [0.0237, 0.1], [0.0319, 0.07], [0.0443, 0.045], [0.061, 0.025]];
    for (const [d, g] of taps) {
        const o = Math.floor(d * R);
        for (let i = 0; i < x.length && i + o < out.length; i++) out[i + o] += x[i] * g * wet;
    }
    return out;
}
function finish(x, R, peak)
{
    // no DC, a tanh at the top (not a hard clip), the level, and the last 6 ms faded so it ends on silence
    filt(x, 'hp', 24, 0.7, R);
    let m = 0;
    for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
    const g = m > 0 ? peak / m : 0;
    for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g * 1.25) / Math.tanh(1.25);
    const f = Math.min(x.length, Math.floor(0.006 * R));
    for (let i = 0; i < f; i++) x[x.length - 1 - i] *= i / f;
    for (let i = 0; i < Math.min(x.length, 24); i++) x[i] *= i / 24;   // (a hair of attack: no click at the start)
    return x;
}

// ---------------------------------------------------------------- the sounds
// a block of wood or plastic landing on the ground: `f0` is its size (bigger: lower), `hard` how sharp the contact
function block(R, f0, hard, seed)
{
    const rnd = rng(seed), out = new Float32Array(Math.floor(0.5 * R));
    const parts = [[1, 1, 0.075], [2.32, 0.6, 0.045], [4.07, 0.32, 0.03], [6.6, 0.16, 0.018]];
    for (const [r, a, tau] of parts) ring(out, R, 0, f0 * r * (1 + (rnd() - 0.5) * 0.03), a, tau, rnd() * 0.5);
    thump(out, R, 0, f0 * 0.9, f0 * 0.42, 0.045, 0.95, 0.06);
    burst(out, R, 0, 0.006, 0.28 * hard, 0.0016, 'hp', 2200, 0.7, rnd);        // the contact
    burst(out, R, 0, 0.03, 0.34, 0.009, 'bp', 900 + f0 * 2, 1.1, rnd);          // the surface under it
    return finish(room(out, R, 0.12), R, 0.56);
}
// the whole title down: a heavier settle, and bits of grit that jump
function settle(R)
{
    const rnd = rng(77), out = new Float32Array(Math.floor(0.75 * R));
    thump(out, R, 0, 105, 44, 0.12, 1, 0.17);
    ring(out, R, 0, 68, 0.45, 0.12);
    ring(out, R, 0, 122, 0.3, 0.07);
    burst(out, R, 0, 0.08, 0.35, 0.03, 'lp', 700, 0.8, rnd);
    for (let i = 0; i < 5; i++) burst(out, R, 0.035 + rnd() * 0.13, 0.004, 0.1 + rnd() * 0.1, 0.0012, 'hp', 1500 + rnd() * 1500, 0.8, rnd);
    return finish(room(out, R, 0.2, 1.2), R, 0.55);
}
// a tyre rolling by: a seamless loop of 1.5 s, one turn of the wheel (made in stages, one per call: it is the big one)
function* roll(R)
{
    const n = Math.floor(1.5 * R), rnd = rng(1234);
    const low = filtLoop(filtLoop(noise(rnd, n), 'lp', 170, 0.7, R), 'lp', 260, 0.6, R);
    yield;
    const mid = filtLoop(noise(rnd, n), 'bp', 520, 0.8, R);
    const hiss = filtLoop(noise(rnd, n), 'bp', 2400, 0.7, R);
    yield;
    const out = new Float32Array(n);
    const treads = 12;   // blocks of tread in a turn
    for (let i = 0; i < n; i++) {
        const t = i / n, beat = 0.5 + 0.5 * Math.sin(2 * Math.PI * treads * t);
        out[i] = low[i] * 3.2 + mid[i] * 0.8 * (0.3 + 0.7 * beat * beat) + hiss[i] * 0.05 * beat;
    }
    yield;
    // each block of tread slaps the ground; the wrap makes the loop whole
    for (let k = 0; k < treads; k++) {
        const t0 = (k / treads) + (rnd() - 0.5) * 0.008, amp = 0.55 + rnd() * 0.4;
        const slap = new Float32Array(Math.floor(0.03 * R));
        const bit = filt(noise(rnd, slap.length), 'lp', 650, 0.8, R);
        for (let i = 0; i < slap.length; i++) out[(Math.floor(t0 * n) + i + n) % n] += amp * 0.55 * bit[i] * Math.exp(-i / (0.007 * R)) * 3;
    }
    // the flat spot: one lump a turn
    for (let i = 0; i < Math.floor(0.2 * R); i++) out[i] += 0.75 * Math.sin(2 * Math.PI * 62 * i / R) * Math.exp(-i / (0.05 * R));
    let m = 0;
    for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(out[i]));
    for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] / m * 0.62 * 1.2) / Math.tanh(1.2);
    return filtLoop(out, 'lp', 3200, 0.6, R);   // (a tyre has no top end to speak of)
}
// air going past: noise through a band that sweeps up, in and out like a bell
function swish(R, f0, f1, dur, amp, seed)
{
    const rnd = rng(seed), n = Math.floor(dur * R), x = noise(rnd, n), b = new Biquad(R);
    for (let i = 0; i < n; i += 64) {
        const u = i / n;
        b.set('bp', f0 * Math.pow(f1 / f0, u), 0.9);
        b.run(x, i, Math.min(n, i + 64));
    }
    for (let i = 0; i < n; i++) { const u = i / n, e = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 2); x[i] *= e * amp; }
    filt(x, 'lp', 6500, 0.7, R);
    return finish(x, R, 0.4);
}
// a small knock for a button: wood or hard plastic being tapped. Noise is what rings it (a band of noise through a
// narrow filter has no clean pitch to it, as a bare sine would: that is what makes a bleep), plus a touch of the
// contact, and for the bigger ones a body thump
function knock(R, f, tau, body, hard, seed)
{
    const rnd = rng(seed), n = Math.floor(Math.max(0.09, tau * 8 + 0.03) * R), out = new Float32Array(n);
    const bands = [[1, 1, 1], [2.43, 0.55, 0.55], [4.1, 0.28, 0.35]];
    for (const [r, a, t] of bands) {
        const len = Math.min(n, Math.floor(tau * 7 * R)), x = filt(noise(rnd, len), 'bp', f * r * (1 + (rnd() - 0.5) * 0.04), 9, R);
        // (a narrow band of noise comes out quiet: lift it)
        for (let i = 0; i < len; i++) out[i] += x[i] * a * 9 * Math.exp(-i / (tau * t * R));
    }
    ring(out, R, 0, f, 0.25, tau * 0.7, rnd() * 6);
    if (body) thump(out, R, 0, body * 1.6, body * 0.85, 0.02, 0.8, tau * 0.9);
    burst(out, R, 0, 0.003, 0.3 * hard, 0.0008, 'hp', 2800, 0.7, rnd);
    return finish(out, R, 0.5);
}
// the go: a dull thump and a breath of air
function go(R)
{
    const rnd = rng(9), out = new Float32Array(Math.floor(0.7 * R));
    thump(out, R, 0, 190, 58, 0.09, 1, 0.14);
    ring(out, R, 0, 95, 0.35, 0.1);
    burst(out, R, 0, 0.004, 0.25, 0.001, 'hp', 2000, 0.7, rnd);
    const air = swish(R, 450, 2300, 0.45, 1, 31);
    for (let i = 0; i < air.length && i < out.length; i++) out[i] += air[i] * 0.4;
    return finish(room(out, R, 0.15), R, 0.6);
}

// name -> how to make it, how loud it plays, which setting lets it play, and whether it loops
const SOUNDS = {
    land1: { make: R => block(R, 150, 1, 11), gain: 0.88, group: 'startup' },
    land2: { make: R => block(R, 188, 0.9, 12), gain: 0.88, group: 'startup' },
    land3: { make: R => block(R, 236, 0.8, 13), gain: 0.88, group: 'startup' },
    settle: { make: settle, gain: 0.95, group: 'startup' },
    roll: { make: roll, gain: 1, group: 'startup', loop: true },
    swish: { make: R => swish(R, 900, 2600, 0.38, 1, 5), gain: 0.75, group: 'startup' },
    tick: { make: R => knock(R, 1400, 0.009, 0, 1, 21), gain: 0.8, group: 'ui' },
    move: { make: R => knock(R, 1100, 0.011, 0, 0.8, 22), gain: 0.75, group: 'ui' },
    accept: { make: R => knock(R, 600, 0.03, 130, 1, 23), gain: 1, group: 'ui' },
    back: { make: R => knock(R, 800, 0.016, 90, 0.6, 24), gain: 0.8, group: 'ui' },
    tab: { make: R => knock(R, 950, 0.014, 0, 0.8, 25), gain: 0.75, group: 'ui' },
    on: { make: R => knock(R, 1900, 0.008, 0, 1, 26), gain: 0.75, group: 'ui' },
    off: { make: R => knock(R, 1200, 0.01, 0, 0.9, 27), gain: 0.75, group: 'ui' },
    denied: { make: R => knock(R, 190, 0.035, 80, 0.3, 28), gain: 1, group: 'ui' },
    go: { make: go, gain: 1, group: 'ui' },
};
const lib = {};
const queue = Object.keys(SOUNDS);   // (in the order they are likely to be wanted: the start-up first)
const ORDER = ['roll', 'land1', 'land2', 'land3', 'swish', 'settle', 'tick', 'move', 'accept', 'back', 'tab', 'on', 'off', 'denied', 'go'];
queue.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

let current = null;   // { name, def, gen } : a sound being made in stages
function step()
{
    if (!current) {
        const name = queue.shift();
        const def = SOUNDS[name];
        if (!ensure()) { queue.length = 0; return; }
        current = { name, def, t0: H5.now(), gen: null };
        const made = def.make(ctx.sampleRate);
        if (made && typeof made.next === 'function') { current.gen = made; return; }
        return done(made);
    }
    const r = current.gen.next();
    if (r.done) done(r.value);
}
function done(data)
{
    const { name, def, t0 } = current;
    current = null;
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.getChannelData(0).set(data);
    lib[name] = { buf, gain: def.gain, loop: !!def.loop, group: def.group };
    attachPools(name);
    override(name);
}
// (for tests: make one now, in full)
function build(name)
{
    queue.splice(queue.indexOf(name) >= 0 ? queue.indexOf(name) : queue.length, 1);
    if (!ensure()) return;
    let made = SOUNDS[name].make(ctx.sampleRate);
    if (made && typeof made.next === 'function') { let r; while (!(r = made.next()).done); made = r.value; }
    current = { name, def: SOUNDS[name], t0: H5.now() };
    done(made);
}
// a sound of the user's own, if there is one
function override(name)
{
    for (const ext of ['ogg', 'mp3']) {
        const path = H5.paths.data + '/sounds/' + name + '.' + ext;
        let bytes = null;
        try { if (H5.exists(path)) bytes = H5.readBytes(path); } catch (e) { bytes = null; }
        if (!bytes) continue;
        ctx.decodeAudioData(bytes, b => { if (lib[name]) { lib[name].buf = b; lib[name].user = true; H5.log(1, 'sfx: ' + name + ' from ' + path); } }, () => H5.log(1, 'sfx: ' + path + ' could not be read'));
        return;
    }
}
// a step at a time over the first frames, so building them never holds up one
J.beforeFrame.push(() => {
    if (!warming) return;
    // at least one step a frame, and more only while the frame has time (a step is a few ms)
    const t0 = H5.now();
    do { if (!queue.length && !current) return; step(); } while ((queue.length || current) && H5.now() - t0 < 3);
});
let warming = false;
function warm() { warming = true; if (!manifest) loadManifest(); }

// ---------------------------------------------------------------- sound sets (app/sounds/sets.json)
// A set says which recorded file (or files, one picked each time) plays for which cue; a cue it does not name, or a
// file that is not there, keeps the sound this file makes itself. The user's own files in <data>/sounds win over both.
let manifest = null, activeSet = null, loadingSet = 0, setBusy = true;
const SOUND_DIR = () => H5.paths.app + '/sounds/';
function loadManifest()
{
    manifest = { sets: [], all: {}, default: '' };
    try {
        const text = H5.readText(SOUND_DIR() + 'sets.json');
        const m = text ? JSON.parse(text) : null;
        if (m && Array.isArray(m.sets)) manifest = { sets: m.sets.filter(x => x && typeof x.id === 'string' && x.map && typeof x.map === 'object'), all: m.all || {}, default: m.default || '' };
    } catch (e) { H5.log(1, 'sfx: sets.json: ' + e); }
    G.HW_SFX.sets = manifest.sets.map(x => [x.label || x.id, x.id]);
    useSet(S.get('audio.soundSet'));
}
function readSound(rel)
{
    for (const ext of ['.ogg', '.mp3']) {
        try { const path = SOUND_DIR() + rel + ext; if (H5.exists(path)) { const b = H5.readBytes(path); if (b) return b; } } catch (e) { }
    }
    return null;
}
// make `id` the set in use; `then` is called when its files are all in (or have failed)
function useSet(id, then)
{
    if (!manifest || (!ctx && !ensure())) { if (then) then(); return; }
    const set = manifest.sets.find(x => x.id === id) || manifest.sets.find(x => x.id === manifest.default) || manifest.sets[0] || null;
    const ticket = ++loadingSet;
    setBusy = true;
    activeSet = set ? set.id : null;
    for (const k of Object.keys(pendingPools)) delete pendingPools[k];
    for (const name of Object.keys(lib)) if (lib[name].pool) { delete lib[name].pool; }
    if (lib.pass && !SOUNDS.pass) delete lib.pass;
    if (!set) { setBusy = false; if (then) then(); flush(); return; }
    const map = Object.assign({}, set.noall ? {} : manifest.all, set.map);
    let waiting = 1;
    const one = () => { if (--waiting === 0 && ticket === loadingSet) { setBusy = false; if (then) then(); flush(); } };
    for (const name of Object.keys(map)) {
        const def = map[name];
        if (!def || !Array.isArray(def.files)) continue;
        const pool = [];
        for (const rel of def.files) {
            const bytes = readSound(rel);
            if (!bytes) continue;
            waiting++;
            ctx.decodeAudioData(bytes, b => { if (ticket === loadingSet) pool.push({ buf: b, rel }); one(); }, () => { H5.log(1, 'sfx: ' + rel + ' could not be read'); one(); });
        }
        const e = lib[name] || (SOUNDS[name] ? null : (lib[name] = { buf: null, gain: 1, loop: false, group: name === 'pass' ? 'startup' : 'ui', file: true }));
        if (e) { e.setGain = def.gain === undefined ? 1 : def.gain; e.setRate = def.rate || 1; e.setVary = def.vary || 0; e.pool = pool; }
        else (pendingPools[name] = pendingPools[name] || []).push({ def, pool });
    }
    one();
}
const pendingPools = {};
const loadedCbs = [];
function flush() { while (loadedCbs.length) { try { loadedCbs.shift()(); } catch (e) { J.reportError(e, 'sfx'); } } }
const whenLoaded = cb => { if (!setBusy) cb(); else loadedCbs.push(cb); };
// (a built sound is in `lib` only once it has been made: its pool waits until then)
function attachPools(name)
{
    const q = pendingPools[name];
    if (!q) return;
    delete pendingPools[name];
    const last = q[q.length - 1];
    lib[name].setGain = last.def.gain === undefined ? 1 : last.def.gain;
    lib[name].setRate = last.def.rate || 1;
    lib[name].setVary = last.def.vary || 0;
    lib[name].pool = last.pool;
}
let lastPick = {};
function pick(name, e)
{
    const pool = e.pool;
    if (e.user || !pool || !pool.length) return null;
    let i = Math.floor(Math.random() * pool.length);
    if (pool.length > 1 && i === lastPick[name]) i = (i + 1) % pool.length;
    lastPick[name] = i;
    return pool[i];
}

// ---------------------------------------------------------------- playing
// (voices are counted by when they end, not by their 'ended' events: should one never come, the count still falls)
const voices = [];
const MAX_LIVE = 48;
function liveCount()
{
    const now = ctx.currentTime;
    for (let i = voices.length - 1; i >= 0; i--) if (voices[i] < now) voices.splice(i, 1);
    return voices.length;
}
const allowed = e => e.group === 'startup' ? S.get('audio.startupSound') : S.get('audio.menuSounds');
function voice(e, o, name)
{
    const c = ctx;
    const src = c.createBufferSource();
    // a recorded file of the set in use, if the cue has one (and the user has not put a file of their own)
    const p = name ? pick(name, e) : null;
    const buf = p ? p.buf : e.buf;
    src.buffer = buf;
    src.loop = !!o.loop;
    const vary = o.vary || (p && e.setVary) || 0;
    const rate = (o.rate || 1) * (p ? e.setRate : 1) * (vary ? 1 + (Math.random() - 0.5) * 2 * vary : 1);
    if (rate !== 1) src.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = (o.gain === undefined ? 1 : o.gain) * (p ? e.setGain : e.gain);
    src.connect(g);
    let pan = null, tail = g;
    if (o.pan !== undefined) { pan = c.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, o.pan)); g.connect(pan); tail = pan; }
    tail.connect(master);
    voices.push(c.currentTime + (o.delay || 0) + (o.loop ? 30 : buf.duration / rate) + 0.1);
    src.addEventListener('ended', () => { try { src.disconnect(); g.disconnect(); if (pan) pan.disconnect(); } catch (x) { } });
    src.start(c.currentTime + (o.delay || 0));
    return { src, g, pan, buf };
}
// o: { gain, rate, vary (a fraction: 0.04 is up to 4% either way), pan (-1..1), delay (s) }
function play(name, o = {})
{
    const e = lib[name];
    if (!e || !ctx || !allowed(e) || liveCount() >= MAX_LIVE || (!e.buf && !(e.pool && e.pool.length))) return null;
    try { return voice(e, o, name); } catch (x) { H5.log(1, 'sfx: ' + name + ': ' + x); return null; }
}
// the wheel's rumble across a stretch of `secs` seconds, left to right: loud in the middle
function rollBy(secs, level = 1, delay = 0)
{
    const e = lib.roll;
    if (!e || !ctx || !allowed(e)) return null;
    try {
        const v = voice(e, { loop: true, gain: 0, pan: -0.95, delay });
        const t = ctx.currentTime + delay;
        const pts = [[0, 0.02], [0.2, 0.3], [0.5, 0.52], [0.8, 0.3], [1, 0.0]];
        v.g.gain.setValueAtTime(pts[0][1] * level * e.gain, t);
        for (const [u, g] of pts.slice(1)) v.g.gain.linearRampToValueAtTime(g * level * e.gain, t + u * secs);
        v.pan.pan.setValueAtTime(-0.95, t);
        v.pan.pan.linearRampToValueAtTime(0.95, t + secs);
        v.src.stop(t + secs + 0.05);
        return { fadeOut(sec = 0.2) { const n = ctx.currentTime; v.g.gain.cancelScheduledValues(n); v.g.gain.setTargetAtTime(0.0001, n, sec / 4); try { v.src.stop(n + sec * 2); } catch (x) { } } };
    } catch (x) { H5.log(1, 'sfx: roll: ' + x); return null; }
}

// a recording of something passing by (the set's `pass`: a car), once, left to right as it was recorded
function passBy(level = 1, delay = 0)
{
    const e = lib.pass;
    if (!e || !ctx || !allowed(e) || !e.pool || !e.pool.length) return null;
    try {
        const v = voice(e, { gain: level, delay }, 'pass');
        return { fadeOut(sec = 0.3) { const n = ctx.currentTime; v.g.gain.cancelScheduledValues(n); v.g.gain.setTargetAtTime(0.0001, n, sec / 4); try { v.src.stop(n + sec * 2); } catch (x) { } } };
    } catch (x) { H5.log(1, 'sfx: pass: ' + x); return null; }
}

// the landing sounds for letter `k` of `count`: one of three blocks, panned to where the letter is, and the bounces smaller
const LANDS = ['land1', 'land2', 'land3'];
function land(k, count, force = 1)
{
    const pick = LANDS[(k * 7 + 3) % 3];
    return play(pick, { gain: force, vary: 0.05, pan: (k / Math.max(1, count - 1)) * 1.4 - 0.7 });
}

// (is the wheel's sound loaded, whichever the set gives: the recording or the rolling this file makes)
const wheelSound = () => lib.pass && lib.pass.pool && lib.pass.pool.length ? 'pass' : (lib.roll ? 'roll' : null);
G.HW_SFX = { enabled: true, play, roll: rollBy, pass: passBy, wheelSound, loaded: () => !!manifest && !setBusy, whenLoaded, useSet, get setId() { return activeSet; }, sets: [], land, warm, ready: name => !!lib[name] && !!(lib[name].buf || (lib[name].pool && lib[name].pool.length)), names: Object.keys(SOUNDS), SOUNDS, build, lib,
    get context() { return ctx; } };
})(globalThis.__h5);
