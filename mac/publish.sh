#!/bin/bash
# Puts a finished Player Tracker into download/, for everybody to download. Once that is on the main branch on GitHub, every Player Tracker takes
# it at its next start (mac/update.swift).
#   mac/publish.sh "<folder>/Player Tracker.dmg"
# First: a new version number in mac/Info.plist, and mac/check.sh says "Fine." everywhere. Then: commit what this wrote, push it, merge it into main.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(sed -n 's:.*<key>CFBundleShortVersionString</key><string>\([0-9.]*\)</string>.*:\1:p' mac/Info.plist)"
[ -n "$VERSION" ] || { echo "No version in mac/Info.plist."; exit 1; }
FILE="download/Player-Tracker-$VERSION.dmg"
[ ! -f "$FILE" ] || { echo "Version $VERSION is out already. Every new file needs a new version."; exit 1; }
mkdir -p download
rm -f download/Player-Tracker-*.dmg                    # the old one stays in the history
cp "$1" "$FILE"
SUM="$( (shasum -a 256 "$FILE" 2> /dev/null || sha256sum "$FILE") | cut -d ' ' -f 1)"
printf '{ "version": "%s", "sha256": "%s" }\n' "$VERSION" "$SUM" > download/version.json
for doc in README.md docs/player-tracker-app.md; do                      # the links to it
  sed "s:download/Player-Tracker-[0-9.]*[0-9]\.dmg:$FILE:g" "$doc" > "$doc.new" && cat "$doc.new" > "$doc" && rm "$doc.new"
done
cat download/version.json
