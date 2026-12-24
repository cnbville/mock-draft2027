#!/bin/bash
# Double-click to open the player tracker. It first reads any new PFF files (about a minute the first time).
HERE="$(cd "$(dirname "$0")" && pwd)"
if ! python3 --version > /dev/null 2>&1; then
  echo "This needs Python 3. macOS should now offer to install its command line tools. Accept, then open this again."
  read -r -p "Press Return to close."; exit 1
fi
python3 "$HERE/serve.py" "$(dirname "$HERE")" || read -r -p "Press Return to close."
