#!/usr/bin/env bash
# Reads a build's output (ninja prints "[done/total] ..." lines) on stdin, passes it through, and adds a progress bar
# line every few percent, so a long build in GitHub Actions shows how far along it is:
#   ninja ... 2>&1 | bash scripts/progress.sh "Compiling"
label="${1:-Build}"
awk -v label="$label" '
{ print }
match($0, /^\[[0-9]+\/[0-9]+\]/) {
    split(substr($0, 2, RLENGTH - 2), a, "/")
    if (a[2] > 0) {
        p = int(100 * a[1] / a[2])
        if (p >= last + 4 || (p == 100 && last != 100)) {
            last = p; bar = ""
            for (i = 0; i < 25; i++) bar = bar (i < p / 4 ? "#" : "-")
            printf ">>> %s [%s] %3d%%  (%d of %d steps)\n", label, bar, p, a[1], a[2]
        }
    }
    fflush()
}'
