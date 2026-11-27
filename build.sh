#!/bin/sh
# Builds the F.L.U.X desktop apps (Windows, Linux, macOS) into ./dist
# Usage:  ./build.sh            (all platforms)
#         ./build.sh linux      (only targets whose name contains "linux")
# Needs Go 1.26 or newer: https://go.dev/dl/
set -e
command -v go >/dev/null 2>&1 || { echo "Go is not installed. Get it from https://go.dev/dl/" >&2; exit 1; }
cd "$(dirname "$0")/desktop"
exec go run ./build "$@"
