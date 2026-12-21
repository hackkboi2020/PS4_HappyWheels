#!/usr/bin/env bash
# Prints a step line with a bar, for logs that show how far a job is:   scripts/ci-step.sh 3 7 "Unpack the package"
n="$1"; total="$2"; shift 2
bar=""; for ((i = 1; i <= total; i++)); do if [ "$i" -le "$n" ]; then bar+="#"; else bar+="-"; fi; done
echo
echo ">>> [$bar] step $n of $total: $*"
