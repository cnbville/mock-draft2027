#!/bin/bash
# Builds "Player Tracker.app" on a Mac from mac/, app/ and tracker/, for Apple and Intel chips. Needs only Apple's command line tools
# (xcode-select --install).
#   mac/build.sh [folder]          puts the app in that folder (default build/)
#   mac/build.sh --dmg [folder]    and "Player Tracker.dmg" next to it (its window: mac/dmg.py). Needs a Python 3.11 or newer; dmgbuild
#                                  comes from PyPI into a temporary folder
#   mac/build.sh --test [folder]   the same app with the self test in mac/selftest.swift, under its own name and id
# The app has no Apple developer id (the signature is "ad hoc"). It opens without a word on the Mac that built it. A downloaded one is
# blocked the first time: see docs/player-tracker-app.md.
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="Player Tracker"; ID="com.cnbville.playertracker"; CODE=(mac/main.swift mac/update.swift); DMG=
case "${1:-}" in
  --test) shift; NAME="Player Tracker Test"; ID="$ID.test"; CODE=(-D SELFTEST "${CODE[@]}" mac/selftest.swift);;
  --dmg) shift; DMG=1;;
esac
OUT="${1:-build}"; APP="$OUT/$NAME.app"; IN="$APP/Contents"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
rm -rf "$APP"
mkdir -p "$IN/MacOS" "$IN/Resources/tracker"
for chip in arm64 x86_64; do swiftc -O -target "$chip-apple-macos12.0" -o "$TMP/$chip" "${CODE[@]}"; done
lipo -create "$TMP/arm64" "$TMP/x86_64" -output "$IN/MacOS/$NAME"
sed -e "s/com\.cnbville\.playertracker/$ID/" -e "s/>Player Tracker</>$NAME</" mac/Info.plist > "$IN/Info.plist"
case "$ID" in *.test) plutil -insert LSUIElement -bool true "$IN/Info.plist";; esac          # no icon in the Dock, see the self test in mac/main.swift
cp src-tauri/icons/icon.icns "$IN/Resources/"
cp -Rp app "$IN/Resources/"
cp -p tracker/history.py tracker/draft_model.py tracker/draft_features.py tracker/nfl_level.py tracker/recent_weeks.py tracker/get_new_data.sh tracker/class-2027.json.gz "$IN/Resources/tracker/"
find "$APP" -name .DS_Store -delete
xattr -cr "$APP"
# Without a developer id macOS knows an app by the exact files of one version, and asks again for the Downloads folder after each update. So the
# signature says that the app's id is what makes it this app.
codesign --force --sign - --requirements "=designated => identifier \"$ID\"" "$APP"
codesign --verify --strict "$APP"
echo "$APP"
[ -n "$DMG" ] || exit 0

PY="$(for p in python3 python3.14 python3.13 python3.12 python3.11 /opt/homebrew/bin/python3 /usr/local/bin/python3; do
  "$p" -c 'import sys; sys.exit(sys.version_info < (3, 11))' 2> /dev/null && command -v "$p" && break; done || true)"
[ -n "$PY" ] || { echo "The .dmg needs a Python 3.11 or newer."; exit 1; }
"$PY" -m venv "$TMP/venv"
"$TMP/venv/bin/pip" install -q --disable-pip-version-check dmgbuild==2.0.0
for try in 1 2 3; do            # a busy Mac sometimes refuses one of the steps with disk images
  rm -f "$OUT/$NAME.dmg"
  "$TMP/venv/bin/dmgbuild" -s mac/dmg.py -D app="$APP" "$NAME" "$OUT/$NAME.dmg" && break
  [ "$try" -lt 3 ] || exit 1
  sleep 5
done
hdiutil verify -quiet "$OUT/$NAME.dmg"
echo "$OUT/$NAME.dmg"
