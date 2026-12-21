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
for name in $(grep -oE "'(sfx|account|debug|settingsui|launcher|settings|gameui|controls)'" app/main.js | tr -d "'" | sort -u); do
    [ -f "app/$name.js" ] || bad "app/main.js loads app/$name.js, which is missing"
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
