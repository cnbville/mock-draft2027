#!/usr/bin/env python3
"""Tries the app's own updates (mac/update.swift) with the test build. Part of mac/check.sh, on a Mac, about a minute.

  python3 mac/check_update.py "<folder>/Player Tracker Test.app" <work folder>                   nothing comes from the web
  python3 mac/check_update.py "<folder>/Player Tracker Test.app" <work folder> --github [branch]   the real one on GitHub: found, fetched, opened, checked

A made-up version 99.0 waits in a folder like download/. The test app has to go over to it by itself. It has to stay as it is when there is nothing
newer, no internet, a damaged download, a wrong app, or no way to replace it. The real one is refused at the last step, because its id is not the
test app's: that is as far as this can go without touching the app you use.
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
GITHUB = 'https://raw.githubusercontent.com/cnbville/mock-draft2027/%s/download/version.json'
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


def rooms():
    folder = Path(run('getconf', 'DARWIN_USER_TEMP_DIR').strip()) / 'TemporaryItems'
    return {p.name for p in folder.glob('NSIRD_Player Tracker Test*')} if folder.exists() else set()


def go(work, app, there, env=(), wait=60):
    """Starts the app, waits until it has quit (and the one it opened again too), and says what was seen."""
    home = work / 'home'
    home.mkdir(parents=True, exist_ok=True)
    (work / 'test.js').write_text(PAGE)
    out, before = work / 'result.json', rooms()
    if out.exists():
        out.unlink()
    with open(work / 'log.txt', 'a') as said:
        subprocess.Popen([app / 'Contents/MacOS' / info(app)['CFBundleExecutable'], '-folder', work / 'pff'], stdout=said, stderr=said,
                         env={**os.environ, 'TRACKER_HOME': str(home), 'TRACKER_TEST': str(work / 'test.js'), 'TRACKER_UPDATES': there, **dict(env)})
    end, running = time.time() + wait, True
    while time.time() < end and (running or not out.exists()):
        time.sleep(0.25)
        running = subprocess.run(['pgrep', '-f', str(app)], capture_output=True).returncode == 0
    a, notes = json.loads(out.read_text()) if out.exists() else {}, home / 'app-updates.txt'
    signed = subprocess.run(['codesign', '--verify', '--strict', str(app)], capture_output=True).returncode == 0
    return {'shown': (a.get('result') or {}).get('version'), 'card': a.get('card'), 'on disk': info(app)['CFBundleShortVersionString'], 'signed': signed,
            'log': notes.read_text().strip()[18:] if notes.exists() else '', 'left behind': sorted(rooms() - before), 'still running': running}


def main(app, work, github=None):
    app, work = Path(app).resolve(), Path(work).resolve()
    shutil.rmtree(work, ignore_errors=True)
    now = info(app)['CFBundleShortVersionString']
    forget = lambda: subprocess.run(['defaults', 'delete', ID, 'updating'], capture_output=True)
    forget()
    if github:
        old = copy(app, work / 'place', CFBundleShortVersionString='0.1')
        seen = go(work, old, GITHUB % github, wait=120)
        print(json.dumps(seen))
        good = seen['on disk'] == '0.1' and seen['shown'] == '0.1' and 'signature' in seen['log'] and not seen['left behind']
        print('Fine.' if good else 'TROUBLE:\nthe real one was not found, fetched and opened')
        return not good

    made = work / 'made'
    new = image(copy(app, made / 'new', CFBundleShortVersionString='99.0'), made / 'new.dmg')
    foreign = image(copy(app, made / 'foreign', CFBundleShortVersionString='99.0', CFBundleIdentifier='com.example.other'), made / 'foreign.dmg')
    later = image(copy(app, made / 'later', CFBundleShortVersionString='99.0', LSMinimumSystemVersion='99.0'), made / 'later.dmg')
    changed = copy(app, made / 'changed', CFBundleShortVersionString='99.0')
    with open(changed / 'Contents/Resources/app/index.html', 'a') as f:
        f.write('<!-- changed after it was signed -->')
    changed = image(changed, made / 'changed.dmg')
    took, stays, out = f'99.0 took the place of {now}', (now, now, '', ''), 'Version 99.0 is out.'
    # name: (version.json: the version it names or its text, the .dmg next to it, more for the environment,
    #        (version the page shows, version on disk, what the log has, what the card says))
    cases = {
        'a newer version': ('99.0', new, {}, ('99.0', '99.0', took, '')),
        'nothing newer': (now, new, {}, stays),
        'an older one': ('0.9', new, {}, stays),
        'no internet': (None, None, {}, stays),
        'an answer that is something else': ('<html>', None, {}, stays),
        'the file is missing': ('99.0', None, {}, (now, now, '99.0 did not go in', '')),
        'a damaged download': ('99.0', new, {'damaged': '1'}, (now, now, 'did not arrive whole', '')),
        'another version than it says': ('99.1', new, {}, (now, now, 'another version', '')),
        'another app': ('99.0', foreign, {}, (now, now, 'signature', '')),
        'a changed app': ('99.0', changed, {}, (now, now, 'signature', '')),
        'it needs a newer macOS': ('99.0', later, {}, (now, now, 'needs macOS 99.0', '')),
        'a slow download goes in at the end': ('99.0', new, {'TRACKER_PATIENCE': '0'}, (now, '99.0', took, 'Version 99.0 is ready.')),
        'a folder nobody may change': ('99.0', new, {}, (now, now, '', out)),
        'it failed the last time': ('99.0', new, {}, (now, now, '', out)),
    }
    bad = []
    for n, (name, (version, dmg, env, expected)) in enumerate(cases.items()):
        here = work / str(n)
        copy(app, here / 'place')
        there = here / 'download/version.json'
        there.parent.mkdir()
        if dmg:
            shutil.copy(dmg, there.parent / f'Player-Tracker-{version}.dmg')
        if version:
            sum = hashlib.sha256(b'' if 'damaged' in env or not dmg else dmg.read_bytes()).hexdigest()
            there.write_text(version if version[0] == '<' else json.dumps({'version': version, 'sha256': sum}))
        if name == 'a folder nobody may change':
            (here / 'place').chmod(0o555)
        if name == 'it failed the last time':
            run('defaults', 'write', ID, 'updating', '99.0')
        try:
            seen = go(here, here / 'place' / app.name, there.as_uri(), env)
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
    sys.exit(main(*sys.argv[1:3], github=(sys.argv[4:] or ['main'])[0] if '--github' in sys.argv[3:4] else None))
