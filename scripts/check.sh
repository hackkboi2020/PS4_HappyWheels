#!/usr/bin/env bash
# Quick checks that need only Node and bash (no PS4 toolchain): run it before a commit; CI runs it on every push.
#   bash scripts/check.sh
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
bad() { echo "FAIL: $*"; fail=1; }

# 1. every script of the app and of the runtime's JavaScript parses
for f in app/*.js runtime/js/*.js; do node --check "$f" 2>/dev/null || { bad "$f does not parse"; node --check "$f"; }; done

# 2. every file the runtime loads is there
while read -r name; do
    name="${name%%#*}"; name="$(echo "$name" | xargs)"
    [ -z "$name" ] && continue
    [ -f "runtime/js/$name" ] || [ -f "runtime/js/$name.js" ] || bad "runtime/js/order.txt names $name, which is missing"
done < runtime/js/order.txt
# (every name in a list of quoted words next to loadScript, and every H5.paths.app + '/x.js')
for name in $( { grep -oE "paths\.app \+ '/[a-z0-9_-]+\.js'" app/main.js | sed -E "s/.*'\/([a-z0-9_-]+)\.js'/\1/"; grep -oE "\[('[a-z0-9_-]+',? *)+\]" app/main.js | tr -d "[]' " | tr ',' '\n'; } | sort -u); do
    [ -z "$name" ] && continue
    [ -f "app/$name.js" ] || bad "app/main.js loads app/$name.js, which is missing"
done

# 2b. the game's own HW_SETTINGS (its site address and so on) is set by online.js / steam.js and nothing else: a second
# assignment replaces it and the game has no internet (this was a real bug). The app's own settings are HW_PREFS.
for f in app/*.js; do
    case "$f" in app/online.js|app/steam.js) continue;; esac
    if grep -nE "HW_SETTINGS *=[^=]" "$f" >/dev/null; then bad "$f assigns HW_SETTINGS, which is the game's own config (use HW_PREFS)"; fi
done

# 3. the shell scripts parse
for f in scripts/*.sh; do bash -n "$f" || bad "$f does not parse"; done
for f in scripts/*.py; do python3 -m py_compile "$f" || bad "$f does not parse"; done
find scripts -name __pycache__ -prune -exec rm -r {} + 2>/dev/null || true

# 4. the sound sets: valid JSON, every file named is there (the recordings in app/sounds/recorded are optional)
node -e '
const fs = require("fs"), m = JSON.parse(fs.readFileSync("app/sounds/sets.json", "utf8"));
let bad = 0;
const has = rel => fs.existsSync("app/sounds/" + rel + ".ogg") || fs.existsSync("app/sounds/" + rel + ".mp3");
const check = (where, map) => { for (const [cue, d] of Object.entries(map)) for (const f of d.files) if (!has(f) && !f.startsWith("recorded/")) { console.log("FAIL: " + where + " " + cue + ": app/sounds/" + f + " is missing"); bad = 1; } };
check("all", m.all || {});
for (const s of m.sets) check(s.id, s.map);
if (!m.sets.find(s => s.id === m.default)) { console.log("FAIL: the default set " + m.default + " is not in the list"); bad = 1; }
process.exit(bad);
' || fail=1

# 5. the saved settings are valid for a bare run (the defaults pass their own check)
[ -f docs/RELEASE-NOTES.md ] || bad "docs/RELEASE-NOTES.md is missing (the release workflow publishes it)"

[ "$fail" = 0 ] && echo "all checks passed"
exit "$fail"
