# The Player Tracker app

A normal Mac app: it sits in Applications, opens from Spotlight or the Dock, and shows the tracker and the mock draft in its own window. Asked for by Raichel on 2026-12-24, as a `.dmg` to download. The PFF files stay where they are.

**Download**: [the newest version](https://github.com/cnbville/mock-draft2027/raw/main/download/Player-Tracker-1.3.dmg), on GitHub since 2026-12-25 (asked for by Raichel). Later versions install themselves.

It is not the Mock Draft 2027 app (`docs/mac-app.md`). That one is the free version, built on GitHub, and can't read PFF files.

## Opening it the first time
1. Open the `.dmg` and drag **Player Tracker** into **Applications**.
2. Open it. A downloaded copy is stopped once, because the app has no Apple developer certificate ($99 a year, published by Apple). Click **Done**, not "Move to Trash".
3. Open **System Settings > Privacy & Security**, scroll down and click **Open Anyway** ([Apple](https://support.apple.com/en-gb/guide/mac-help/mh40616/)). A copy built on the same Mac skips steps 2 and 3.
4. The app asks whether it may look into Downloads. Click **Allow**: the PFF files are there.

**Before the first start**, when you made a board, notes or a list of players in the browser version: open it once more, My Board, **Export**. They belong to the browser, so the app can't see them. In the app: My Board, **Import a board** (tried on 2026-12-25). After the first start the older tracker is in the Trash.

The first start takes over the older tracker in `<pff folder>/tracker`: its data moves to the app's own folder, and what is left of it goes to the Trash. Without an older tracker, the first start reads every PFF file, about two minutes. The draft model on PFF (`draft-model.json`) can't be made from there: see `docs/pff-model.md`.

## A new version
The app gets it by itself (asked for by Raichel, 2026-12-25). Each time it opens, it reads `download/version.json` on the `main` branch of this repo. A newer version is fetched (about 5 MB) and checked, takes the place of the old one, and the app opens again: a few seconds. When that isn't done 15 seconds after the start, you keep working and the new version goes in when you quit. Without internet, or when something about the download is not right, the old version stays. To look right away: Player Tracker menu > **Check for Updates**.

Your board, saved drafts, notes and the PFF data stay: they are not in the app itself. New PFF data still comes with **Get new PFF data**, not by itself.

- **Versions 1.0 to 1.2 can't do this yet.** So 1.3 goes in by hand, once: quit the app, open the new `.dmg`, drag **Player Tracker** into **Applications** and click **Replace**. A downloaded copy needs **Open Anyway** again (step 3 above).
- **When the app can't replace itself** (it runs from the `.dmg`, or another account owns it), a card says so and leads to the download.
- **Downloads folder**: macOS knows an app without a developer certificate by the exact files of one version, and asks for Downloads again after each update. From 1.3 on the signature says that the app's id is enough (`mac/build.sh`). Whether macOS then stays quiet shows at the first update after 1.3.

Picked by Claude, confirm later: it installs without asking first; the 15 seconds; a version goes back only by hand.

## Publishing a version
1. Raise the version in `mac/Info.plist`, write what is new at the top of `app/js/news.js`, and commit.
2. On a Mac: `mac/check.sh`. Every part has to say "Fine.".
3. `mac/publish.sh "<folder>/app/Player Tracker.dmg"` puts the file into `download/`, writes its version and checksum into `download/version.json`, and points the links to it. Commit that and push it.
4. `python3 mac/check_update.py "<folder>/Player Tracker Test.app" <work folder> --github <branch>`: the real file has to be found, fetched and opened.
5. Merge it into `main`, with Raichel's OK. From then on every Player Tracker takes it at its next start.

The app trusts the repo: who can change its `main` branch can change the app on every Mac that has it. The `.dmg` lies in the repo itself, because Claude's sessions may not make GitHub releases. Each version adds about 5 MB to the repo's history.

## Where things are

| What | Where |
|---|---|
| Your PFF files | `~/Downloads/pff`. Another folder: Player Tracker menu > Choose PFF Folder |
| What the app made from them, with the draft model and the class | `~/Library/Application Support/Player Tracker/data`. Never clear it: `draft-model.json` exists only there |
| The PFF files from before the last update, and its log | `before-last-update` and `update-log.txt`, next to `data` |
| When which version of the app went in | `app-updates.txt`, next to `data` |
| A copy of your board | `my-board.json`, next to `data` |
| Photos and logos from the web | `~/Library/Caches/com.cnbville.playertracker/img` |

## Every week
**Get new PFF data**, on the Players page or in the File menu. It runs `tracker/get_new_data.sh`, about 10 minutes, and shows how far it is. The PFF key comes from the Mac's Keychain. The app never shows or saves it. Files that you add to the folder yourself are read each time the app opens, and with File > Look for New Files. When the folder is away (another name, a drive that is not plugged in), the app says so and has a button to look again.

## How it is made
- `mac/main.swift`: one window with a web view on `app/`. The app hands the page its files itself, so there is no web server and no other program can read the data. The page's side is `app/js/platform.js` and `app/js/ui/pff-update.js`.
- `mac/update.swift`: new versions, and the card about them.
- `tracker/history.py` does the reading, with the Python of Apple's command line tools.
- Nothing from PFF is inside the app or the `.dmg`. They hold the code, the free data in `app/data` and `tracker/class-2027.json.gz`.

## Building it
On a Mac with Apple's command line tools (`xcode-select --install`). It runs on macOS 12 or newer, on Apple and Intel chips.

```
mac/check.sh                  # builds a test copy, tries every screen on a clone of your PFF files, makes the .dmg and looks inside it
mac/build.sh                  # only build/Player Tracker.app
mac/build.sh --dmg            # and build/Player Tracker.dmg (needs a Python 3.11 or newer)
mac/build.sh --test /tmp/t    # a test copy under its own name
TRACKER_HOME=/tmp/t/home TRACKER_TEST=/tmp/t/selftest.js "/tmp/t/Player Tracker Test.app/Contents/MacOS/Player Tracker Test" -folder /tmp/t/pff
```

`mac/check.sh` is the one to run before anybody gets a new version. It takes about five minutes, during which you can go on working. It changes nothing of yours and ends with "Fine." or a list of what is wrong.

The last line is what it does for the test: it runs `mac/selftest.js` (copy it to `/tmp/t` first) in the test copy: every screen, search, the latest games, 15 histories, two team pages, a whole mock draft with its export, a trade call that it counters, and simulations. It writes `result.json` and pictures next to the script and quits. After that the test copy updates itself from made-up versions (`mac/check_update.py`): a newer version, nothing newer, no internet, a damaged download, a wrong or changed app, a slow connection. **Give it a copy of the PFF folder** (`cp -Rc` takes no space), because the first start moves the older tracker's data.

The pictures in the `.dmg` window come from `mac/dmg-window.html`. The version number is in `mac/Info.plist`.
