#!/bin/bash
# Builds Player Tracker, tries it out with the PFF data on this Mac, and makes the .dmg. Run it before anybody gets a new version:
#   mac/check.sh [folder for the results] [PFF folder]     default: a new temporary folder, and ~/Downloads/pff
# Nothing of yours changes. The test copy works on a clone of the PFF tables and of the app's own data (it takes no space), in the results folder:
# test/result.json and a picture of every screen. mac/selftest.js says what is tested. The clone and the pictures show PFF data, so they stay on
# this Mac. AI_MODEL=file tries a newer draft AI (the `ai` block of draft-model.json) before it goes into the real one.
# Then the test copy has to update itself, from made-up versions: mac/check_update.py. You can go on working meanwhile: all you see of the test
# copy is a thin line at the left edge of the screen.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-$(mktemp -d "${TMPDIR:-/tmp}/player-tracker.XXXXXX")}"
PFF="${2:-$HOME/Downloads/pff}"
mkdir -p "$OUT/test" "$OUT/app" "$OUT/dmg"
OUT="$(cd "$OUT" && pwd)"
T="$OUT/test"
say() { printf '\n== %s (%s s)\n' "$1" "$SECONDS"; }

say "The test copy. The app and its .dmg are made meanwhile"
mac/build.sh --dmg "$OUT/app" > "$OUT/app/build.txt" 2>&1 &
DMGJOB=$!
mac/build.sh --test "$OUT"
if [ ! -d "$T/pff" ]; then
  mkdir -p "$T/pff" "$T/home"
  for d in ncaa-fbs ncaa-fcs nfl weekly extras tracker; do if [ -d "$PFF/$d" ]; then cp -Rc "$PFF/$d" "$T/pff/$d"; fi; done
  # What the app made from them, with the draft model. Before the app's first start it is in the PFF folder
  MADE="$HOME/Library/Application Support/Player Tracker/data"
  if [ ! -d "$T/pff/tracker/data" ] && [ -d "$MADE" ]; then cp -Rc "$MADE" "$T/home/data"; fi
fi
cp mac/selftest.js "$T/selftest.js"
MODEL="$T/pff/tracker/data/draft-model.json"
[ -f "$MODEL" ] || MODEL="$T/home/data/draft-model.json"
if [ -n "${AI_MODEL:-}" ]; then python3 mac/check.py ai "$MODEL" "$AI_MODEL"; fi

say "Every screen, a mock draft, simulations"
TRACKER_HOME="$T/home" TRACKER_TEST="$T/selftest.js" "$OUT/Player Tracker Test.app/Contents/MacOS/Player Tracker Test" -folder "$T/pff" > "$T/log.txt" 2>&1 &
APP=$!
for _ in $(seq 900); do kill -0 "$APP" 2> /dev/null || break; sleep 1; done
if kill "$APP" 2> /dev/null; then echo "It was still running after 15 minutes and was stopped. $T/log.txt has what it said."; fi
python3 mac/check.py result "$T/result.json"
python3 mac/check.py headers "$PFF" "$T/headers.json" || true

say "A new version installs itself"
python3 mac/check_update.py "$OUT/Player Tracker Test.app" "$OUT/update" || true
# What the test copy left in your Library, under its own name
ID=com.cnbville.playertracker.test
rm -rf "$HOME/Library/WebKit/$ID" "$HOME/Library/Caches/$ID" "$HOME/Library/HTTPStorages/$ID" "$HOME/Library/Saved Application State/$ID.savedState"
defaults delete "$ID" 2> /dev/null || true

say "The app and its .dmg"
wait "$DMGJOB" || { cat "$OUT/app/build.txt"; exit 1; }
DMG="$OUT/app/Player Tracker.dmg"
hdiutil attach "$DMG" -readonly -nobrowse -quiet -mountpoint "$OUT/dmg"
python3 mac/check.py inside "$OUT/dmg" "$PFF" || true
hdiutil detach -quiet "$OUT/dmg" || { sleep 5; hdiutil detach -quiet -force "$OUT/dmg"; } || true     # Spotlight may still be looking into it
if xattr "$DMG" | grep -q quarantine; then echo "It carries the quarantine mark."; fi
ls -la "$DMG"
shasum -a 256 "$DMG"
say "Done. Pictures and result.json: $T. The .dmg: $OUT/app"
