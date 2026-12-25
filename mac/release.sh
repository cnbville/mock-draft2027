#!/bin/bash
# Puts a finished Player Tracker on GitHub, for everybody to download. Every Player Tracker finds it there at its next start (mac/update.swift).
#   mac/release.sh "<folder>/Player Tracker.dmg"
# First: a new version number in mac/Info.plist, mac/check.sh says "Fine." everywhere, and the commit is pushed. Needs gh with write access to the
# repo. Nothing is public before the uploaded file is whole. To take a release back: delete it on GitHub. Apps that have it already keep it.
set -euo pipefail
cd "$(dirname "$0")/.."
DMG="$1"; REPO=cnbville/mock-draft2027
VERSION="$(sed -n 's:.*<key>CFBundleShortVersionString</key><string>\([0-9.]*\)</string>.*:\1:p' mac/Info.plist)"
TAG="player-tracker-$VERSION"; COMMIT="$(git rev-parse HEAD)"
SUM="$( (shasum -a 256 "$DMG" 2> /dev/null || sha256sum "$DMG") | cut -d ' ' -f 1)"
[ -n "$VERSION" ] || { echo "No version in mac/Info.plist."; exit 1; }
[ -z "$(git status --porcelain mac app tracker)" ] || { echo "There are changes that are not committed."; exit 1; }
gh api "repos/$REPO/commits/$COMMIT" --silent 2> /dev/null || { echo "Push commit $COMMIT first."; exit 1; }
if gh api "repos/$REPO/releases/tags/$TAG" --silent 2> /dev/null; then echo "Version $VERSION is already out."; exit 1; fi

read -r -d '' NOTES << END || true
A Mac app: the whole history of every college and NFL player from your own PFF files, and a mock draft of the 2027 NFL draft. For macOS 12 or newer, on Apple and Intel chips. No PFF data is inside.

**Install it**
1. Download **Player-Tracker-$VERSION.dmg** below, open it, and drag Player Tracker into Applications.
2. Open it. macOS stops it the first time, because the app has no Apple developer certificate. Click **Done**, then System Settings > Privacy & Security > **Open Anyway**.

**Later versions install themselves** when you open the app. The app has a list of what is new.
END
ID="$(gh api "repos/$REPO/releases" -f tag_name="$TAG" -f target_commitish="$COMMIT" -f name="Player Tracker $VERSION" -f body="$NOTES" -F draft=true --jq .id)"
undo() { gh api -X DELETE "repos/$REPO/releases/$ID" --silent; echo "It did not work. The draft is gone again."; }
trap undo ERR
GOT="$(gh api -X POST -H 'Content-Type: application/x-apple-diskimage' "https://uploads.github.com/repos/$REPO/releases/$ID/assets?name=Player-Tracker-$VERSION.dmg" --input "$DMG" --jq .digest)"
[ "$GOT" = "sha256:$SUM" ]
trap - ERR
gh api -X PATCH "repos/$REPO/releases/$ID" -F draft=false -f make_latest=true --jq '"Out: " + .html_url'
echo "SHA-256 $SUM. Now try it: python3 mac/check_update.py \"<folder>/Player Tracker Test.app\" <work folder> --github"
