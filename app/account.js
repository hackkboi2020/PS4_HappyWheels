// Happy Wheels on h5: the saved sign-in (settings screen > Account). The game's login form takes its text like any
// field of the game: through the system keyboard (js/input.js) or, with a USB keyboard, typed. This saves typing it
// each start, in two ways:
//  - a field that says plainly what it is (type=password, autocomplete=username, an id or name like "password") is
//    filled when the game focuses it, if it is empty (settings: Account > Auto-fill)
//  - the quick menu's "Type saved username" / "Type saved password" fill the field that has the focus, whatever its
//    attributes say: for a form the first way does not recognise
// Nothing is sent anywhere by this file: the game does its own sign-in with what is in its fields. The password is
// never written to the log. (Whether it is kept in the settings file is the "Save password" setting.)
(function (H5) {
'use strict';
const G = globalThis;
const J = H5.js;
const ui = J.ui;
const S = G.HW_SETTINGS;

const USER = /^(user(name)?|login(name)?|e-?mail|account|user[-_ ]?id)$/i;
const PASS = /^(pass(word)?|pwd|passwd)$/i;
// 'user', 'password' or null for a field, from what it says about itself
function fieldKind(el)
{
    const a = n => (el.getAttribute && el.getAttribute(n)) || '';
    const type = (a('type') || '').toLowerCase(), auto = (a('autocomplete') || '').toLowerCase();
    if (type === 'password' || auto === 'current-password' || auto === 'new-password') return 'password';
    if (auto === 'username' || auto === 'email' || type === 'email') return 'user';
    for (const v of [el.id, a('name'), a('placeholder'), a('aria-label')]) {
        const s = String(v || '').trim();
        if (PASS.test(s)) return 'password';
        if (USER.test(s)) return 'user';
    }
    return null;
}
function describe(el)
{
    const a = n => (el.getAttribute && el.getAttribute(n)) || '';
    return '<' + el.localName + (el.id ? '#' + el.id : '') + (a('name') ? ' name=' + a('name') : '') + (a('type') ? ' type=' + a('type') : '') +
        (a('placeholder') ? ' placeholder="' + a('placeholder').slice(0, 30) + '"' : '') + '>';
}
function setValue(el, text)
{
    el.value = text;
    J.fire(el, new G.InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: text }));
    J.fire(el, new G.Event('change', { bubbles: true }));
}

// "Type saved ...": the next field the game focuses gets it (a controller has no focused field to fill while a menu
// is open: the system keyboard would have opened for it and, cancelled, let it go)
let armed = null;   // { kind, until }
const open = J.openKeyboard;
J.openKeyboard = function (el) {
    let kind = null;
    try { kind = el && J.TextControl && el instanceof J.TextControl ? fieldKind(el) : null; } catch (e) { }
    if (el && el.localName) H5.log(1, 'account: field ' + describe(el) + ' reads as ' + (kind || 'neither'));
    if (armed && H5.now() < armed.until && el && !el.disabled && !el.readOnly) {
        const text = armed.kind === 'password' ? S.getPassword() : S.get('account.username');
        const which = armed.kind;
        armed = null;
        if (text) {
            setValue(el, text);
            H5.log(1, 'account: typed the saved ' + which + ' into ' + describe(el));
            if (ui.toast) ui.toast('Typed the saved ' + which, 1800);
            return;
        }
    }
    if (kind && S.get('account.autofill') && !el.disabled && !el.readOnly && el.value === '') {
        const text = kind === 'password' ? S.getPassword() : S.get('account.username');
        if (text) {
            setValue(el, text);
            H5.log(1, 'account: filled the ' + (kind === 'password' ? 'password' : 'username') + ' field');
            return;   // (filled: no keyboard needed)
        }
    }
    return open.apply(this, arguments);
};

function fillFocused(kind)
{
    const el = J.document && J.document._active;
    const text = kind === 'password' ? S.getPassword() : S.get('account.username');
    if (!text) {
        if (ui.toast) ui.toast('No ' + kind + ' saved: add it under Settings > Account', 3500);
        return false;
    }
    if (!el || !(el instanceof J.TextControl) || el.disabled || el.readOnly) {
        armed = { kind, until: H5.now() + 30000 };
        if (ui.toast) ui.toast('Now select the ' + kind + ' field in the game: it is filled for you', 4000);
        return true;
    }
    setValue(el, text);
    H5.log(1, 'account: typed the saved ' + kind + ' into ' + describe(el));
    if (ui.toast) ui.toast('Typed the saved ' + kind, 1800);
    return true;
}

G.HW_ACCOUNT = {
    fillUsername: () => fillFocused('username'),
    fillPassword: () => fillFocused('password'),
    get hasUsername() { return !!S.get('account.username'); },
    get hasPassword() { return !!S.getPassword(); },
};

ui.menuItems.push({ label: 'Type saved username', action: () => { ui.closeMenu(); G.HW_ACCOUNT.fillUsername(); } });
ui.menuItems.push({ label: 'Type saved password', action: () => { ui.closeMenu(); G.HW_ACCOUNT.fillPassword(); } });

})(globalThis.__h5);
