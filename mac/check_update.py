#!/usr/bin/env python3
"""Tries the app's own updates (mac/update.swift) with the test build. Part of mac/check.sh, on a Mac, about a minute.

  python3 mac/check_update.py "<folder>/Player Tracker Test.app" <work folder>            nothing comes from the web
  python3 mac/check_update.py "<folder>/Player Tracker Test.app" <work folder> --github   the newest real release: found, fetched, opened and checked

A made-up version 99.0 waits in a list like GitHub's. The test app has to go over to it by itself. It has to stay as it is when there is nothing
newer, no internet, a damaged download, a wrong app, or no way to replace it. The real release is refused at the last step, because its id is not
the test app's: that is as far as this can go without touching the app you use.
"""
import hashlib
import json
import os
import plistlib
import shutil
import subprocess
import sys
import time
from pathlib import Path

ID = 'com.cnbville.playertracker.test'
GITHUB = 'https://api.github.com/repos/cnbville/mock-draft2027/releases?per_page=20'
PAGE = 'return { version: window.__TRACKER__.version, title: document.title };'


def run(*a):
    p = subprocess.run([str(x) for x in a], capture_output=True, text=True)
    if p.returncode:
        raise SystemExit(f'{" ".join(map(str, a))[:200]}: {p.stderr.strip() or p.stdout.strip()}')
    return p.stdout


def info(app):
    return plistlib.loads((app / 'Contents/Info.plist').read_bytes())


def copy(source, folder, sign=True, **changes):
    """The test app once more in `folder`, with other entries in its Info.plist and signed again."""
    app = folder / source.name
    folder.mkdir(parents=True)
    run('ditto', source, app)
    if changes:
        (app / 'Contents/Info.plist').write_bytes(plistlib.dumps({**info(app), **changes}))
    if changes and sign:
        run('codesign', '--force', '--sign', '-', '--requirements', f'=designated => identifier "{info(app)["CFBundleIdentifier"]}"', app)
    return app


def image(app, file):
    run('hdiutil', 'create', '-quiet', '-ov', '-srcfolder', app.parent, '-volname', 'New', '-format', 'UDZO', file)
    return file


def release(version, file, sum=None, name=None, **more):
    """One release the way GitHub's API lists it."""
    return {'tag_name': f'player-tracker-{version}', 'draft': False, 'prerelease': False, 'html_url': 'https://github.com/cnbville/mock-draft2027/releases', **more,
            'assets': [{'name': name or f'Player-Tracker-{version}.dmg', 'size': file.stat().st_size, 'browser_download_url': file.as_uri(),
                        'digest': 'sha256:' + (sum or hashlib.sha256(file.read_bytes()).hexdigest())}]}


def rooms():
    folder = Path(run('getconf', 'DARWIN_USER_TEMP_DIR').strip()) / 'TemporaryItems'
    return {p.name for p in folder.glob('NSIRD_Player Tracker Test*')} if folder.exists() else set()


def go(work, app, releases, env=(), wait=60):
    """Starts the app, waits until it has quit (and the one it opened again too), and says what was seen."""
    home = work / 'home'
    home.mkdir(parents=True, exist_ok=True)
    (work / 'test.js').write_text(PAGE)
    out, before = work / 'result.json', rooms()
    if out.exists():
        out.unlink()
    with open(work / 'log.txt', 'a') as said:
        subprocess.Popen([app / 'Contents/MacOS' / info(app)['CFBundleExecutable'], '-folder', work / 'pff'], stdout=said, stderr=said,
                         env={**os.environ, 'TRACKER_HOME': str(home), 'TRACKER_TEST': str(work / 'test.js'), 'TRACKER_RELEASES': releases, **dict(env)})
    end, running = time.time() + wait, True
    while time.time() < end and (running or not out.exists()):
        time.sleep(0.25)
        running = subprocess.run(['pgrep', '-f', str(app)], capture_output=True).returncode == 0
    a, notes = json.loads(out.read_text()) if out.exists() else {}, home / 'app-updates.txt'
    signed = subprocess.run(['codesign', '--verify', '--strict', str(app)], capture_output=True).returncode == 0
    return {'shown': (a.get('result') or {}).get('version'), 'card': a.get('card'), 'on disk': info(app)['CFBundleShortVersionString'], 'signed': signed,
            'log': notes.read_text().strip()[18:] if notes.exists() else '', 'left behind': sorted(rooms() - before), 'still running': running}


def main(app, work, github=False):
    app, work = Path(app).resolve(), Path(work).resolve()
    shutil.rmtree(work, ignore_errors=True)
    now = info(app)['CFBundleShortVersionString']
    forget = lambda: subprocess.run(['defaults', 'delete', ID, 'updating'], capture_output=True)
    forget()
    if github:
        old = copy(app, work / 'place', CFBundleShortVersionString='0.1')
        seen = go(work, old, GITHUB, wait=120)
        print(json.dumps(seen))
        good = seen['on disk'] == '0.1' and seen['shown'] == '0.1' and 'signature' in seen['log'] and not seen['left behind']
        print('Fine.' if good else 'TROUBLE:\nthe real release was not found, fetched and opened')
        return not good

    made = work / 'made'
    new = image(copy(app, made / 'new', CFBundleShortVersionString='99.0'), made / 'new.dmg')
    foreign = image(copy(app, made / 'foreign', CFBundleShortVersionString='99.0', CFBundleIdentifier='com.example.other'), made / 'foreign.dmg')
    later = image(copy(app, made / 'later', CFBundleShortVersionString='99.0', LSMinimumSystemVersion='99.0'), made / 'later.dmg')
    changed = copy(app, made / 'changed', CFBundleShortVersionString='99.0')
    with open(changed / 'Contents/Resources/app/index.html', 'a') as f:
        f.write('<!-- changed after it was signed -->')
    changed = image(changed, made / 'changed.dmg')
    quiet = [release('101.0', new, draft=True), release('100.0', new, prerelease=True), release('2.0', new, name='Mock-Draft-2027-99.0.dmg'), release('0.9', new), release(now, new)]
    took, stays, out = f'99.0 took the place of {now}', (now, now, '', ''), 'Version 99.0 is out.'
    # name: (the list of releases, more for its environment, (version the page shows, version on disk, what the log has, what the card says))
    cases = {
        'a newer version': (quiet + [release('99.0', new)], {}, ('99.0', '99.0', took, '')),
        'nothing newer': (quiet, {}, stays),
        'no internet': (None, {}, stays),
        'an answer that is no list': ('<html>', {}, stays),
        'a damaged download': ([release('99.0', new, sum='0' * 64)], {}, (now, now, 'not the file that GitHub describes', '')),
        'a file under a wrong name': ([release('99.1', new)], {}, (now, now, 'another version', '')),
        'another app': ([release('99.0', foreign)], {}, (now, now, 'signature', '')),
        'a changed app': ([release('99.0', changed)], {}, (now, now, 'signature', '')),
        'it needs a newer macOS': ([release('99.0', later)], {}, (now, now, 'needs macOS 99.0', '')),
        'a slow download goes in at the end': ([release('99.0', new)], {'TRACKER_PATIENCE': '0'}, (now, '99.0', took, 'Version 99.0 is ready.')),
        'a folder nobody may change': ([release('99.0', new)], {}, (now, now, '', out)),
        'it failed the last time': ([release('99.0', new)], {}, (now, now, '', out)),
    }
    bad = []
    for n, (name, (releases, env, expected)) in enumerate(cases.items()):
        here = work / str(n)
        copy(app, here / 'place')
        listed = here / 'releases.json'
        if releases:
            listed.write_text(releases if isinstance(releases, str) else json.dumps(releases))
        if name == 'a folder nobody may change':
            (here / 'place').chmod(0o555)
        if name == 'it failed the last time':
            run('defaults', 'write', ID, 'updating', '99.0')
        try:
            seen = go(here, here / 'place' / app.name, listed.as_uri(), env)
        finally:
            (here / 'place').chmod(0o755)
            forget()
        shown, disk, log, card = expected
        good = (seen['shown'], seen['on disk']) == (shown, disk) and seen['signed'] and not seen['left behind'] and not seen['still running'] and \
            (log in seen['log'] if log else not seen['log']) and (seen['card'].startswith(card) if card else not seen['card'])
        print(f'{"ok   " if good else "WRONG"} {name}: {json.dumps(seen)}')
        bad += [] if good else [name]
    print('\n'.join(['TROUBLE:'] + bad) if bad else 'Fine.')
    return bool(bad)


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:3], github='--github' in sys.argv[3:]))
