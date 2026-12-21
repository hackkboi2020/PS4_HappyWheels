#!/usr/bin/env bash
# Makes a new package from an existing Happy Wheels package: the program inside it (eboot.bin) is kept, and this
# project's app files (app/) and runtime scripts (runtime/js/) replace the ones in it. It needs no PS4 toolchain, only
# PkgTool (LibOrbisPkg), so it runs on GitHub's own servers. (What it can't change is the compiled program: C++ changes
# need the full build, docs/BUILDING.md.)
#   PKGTOOL="dotnet /path/PkgTool.Core.dll" bash scripts/repack-pkg.sh <base.pkg> <version XX.YY> <output folder>
set -euo pipefail
HW="$(cd "$(dirname "$0")/.." && pwd)"
BASE="$(readlink -f "$1")"; VERSION="$2"; mkdir -p "$3"; OUT="$(readlink -f "$3")"
[[ "$VERSION" =~ ^[0-9]{2}\.[0-9]{2}$ ]] || { echo "the version must look like 00.08" >&2; exit 2; }
[ -f "$BASE" ] || { echo "no base package at $BASE" >&2; exit 2; }
read -r -a PKGTOOL <<< "${PKGTOOL:?set PKGTOOL to the PkgTool command line}"
export DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 DOTNET_NOLOGO=1 DOTNET_CLI_TELEMETRY_OPTOUT=1
WORK="$(mktemp -d)"; P="$WORK/proj"
step() { bash "$HW/scripts/ci-step.sh" "$1" 6 "$2"; }

step 1 "Unpack the base package ($(du -h "$BASE" | cut -f1))"
"${PKGTOOL[@]}" pkg_makegp4 "$BASE" "$P"
[ -f "$P/Project.gp4" ] && [ -f "$P/eboot.bin" ] || { echo "the base package did not unpack as expected:" >&2; ls -la "$P" >&2; exit 1; }
echo "unpacked: $(find "$P" -type f | wc -l) files, top level: $(ls "$P" | tr '\n' ' ')"
EBOOT_SHA="$(sha256sum "$P/eboot.bin" | cut -d' ' -f1)"

step 2 "Replace the app files and the runtime scripts"
[ -d "$P/h5/js" ] && [ -d "$P/app" ] || { echo "the base package has no h5/js and app folders: is it a Happy Wheels package?" >&2; exit 1; }
rm -rf "$P/app" "$P/h5/js"
mkdir -p "$P/app" "$P/h5/js"
cp -a "$HW/app/." "$P/app/"
cp -a "$HW/runtime/js/." "$P/h5/js/"
echo "$VERSION" > "$P/app/version.txt"
echo "app: $(find "$P/app" -type f | wc -l) files, runtime scripts: $(find "$P/h5/js" -type f | wc -l) files"
[ -d "$P/app/sounds/recorded" ] && echo "recordings: included" || echo "recordings: not in the repository, so the sounds that use them fall back to the ones the app makes"

step 3 "Set the version to $VERSION"
for entry in APP_VER VERSION; do
    "${PKGTOOL[@]}" sfo_setentry "$P/sce_sys/param.sfo" "$entry" --type Utf8 --maxsize 8 --value "$VERSION"
done

step 4 "Update the package's file list"
python3 "$HW/scripts/regp4.py" "$P/Project.gp4" "$P"

step 5 "Build the new package (this takes a minute or two)"
mkdir -p "$WORK/out"
( cd "$P" && "${PKGTOOL[@]}" pkg_build Project.gp4 "$WORK/out" )
MADE="$(ls "$WORK"/out/*.pkg | head -1)"
cp "$MADE" "$OUT/HappyWheels-v$VERSION.pkg"

step 6 "Check the new package by unpacking it again"
"${PKGTOOL[@]}" pkg_makegp4 "$OUT/HappyWheels-v$VERSION.pkg" "$WORK/check" >/dev/null
[ "$(sha256sum "$WORK/check/eboot.bin" | cut -d' ' -f1)" = "$EBOOT_SHA" ] || { echo "CHECK FAILED: the program inside changed" >&2; exit 1; }
for f in app/launcher.js app/sfx.js app/settingsui.js h5/js/kbm.js h5/js/overlay.js; do
    cmp -s "$WORK/check/$f" "$HW/${f/h5\/js/runtime/js}" || { echo "CHECK FAILED: $f is not the project's" >&2; exit 1; }
done
grep -qx "$VERSION" "$WORK/check/app/version.txt" || { echo "CHECK FAILED: version.txt" >&2; exit 1; }
echo "ok: the program is untouched, the app files are the project's"
ls -la "$OUT/HappyWheels-v$VERSION.pkg"
rm -rf "$WORK"
