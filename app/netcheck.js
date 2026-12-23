// Is the PS4 online, and can it reach the game's site? One small request for the site's version.json (what the game
// asks first), with the time it took and the reason if it failed. The launcher shows the result, and Settings > Debug
// can test again. (G.HW_NET: it is not the game's own HW_SETTINGS, which holds the site's address.)
(function (H5) {
'use strict';
const G = globalThis;
const J = H5.js;

const URL = 'https://totaljerkface.com/happy-wheels-js/version.json';
const net = {
    busy: false,
    last: null,   // { ok, ms, status, error, at }
    // callback(result) once; at most one test runs at a time (a second call joins it)
    test(callback) {
        if (callback) waiting.push(callback);
        if (net.busy) return;
        net.busy = true;
        const t0 = H5.now();
        const finish = r => {
            if (!net.busy) return;
            net.busy = false;
            r.ms = Math.round(H5.now() - t0);
            r.at = H5.now();
            net.last = r;
            H5.log(r.ok ? 1 : 2, 'net: ' + (r.ok ? 'reached totaljerkface.com (HTTP ' + r.status + ', ' + r.ms + ' ms)' : 'no connection to totaljerkface.com: ' + r.error + ' (' + r.ms + ' ms)'));
            for (const cb of waiting.splice(0)) { try { cb(r); } catch (e) { J.reportError && J.reportError(e, 'net'); } }
        };
        // (a request that never answers still ends: the runtime's own timeout is 8 s, this is a little later)
        setTimeout(() => finish({ ok: false, status: 0, error: 'no answer in 12 s' }), 12000);
        try {
            J.request2(URL, { method: 'GET', timeout: 8000 }, (bytes, info) => {
                const status = info && info.status || 0;
                if (bytes && status >= 200 && status < 400) finish({ ok: true, status });
                else finish({ ok: false, status, error: info && info.error ? String(info.error) : status ? 'HTTP ' + status : 'the request failed' });
            });
        } catch (e) { finish({ ok: false, status: 0, error: String(e && e.message || e) }); }
    },
    // one line for the screen
    describe(r = net.last) {
        if (!r) return 'Not tested yet';
        return r.ok ? 'Connected to totaljerkface.com (' + r.ms + ' ms)' : 'No connection to totaljerkface.com: ' + r.error;
    },
};
const waiting = [];
G.HW_NET = net;

})(globalThis.__h5);
