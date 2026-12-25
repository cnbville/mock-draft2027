"""The reading part of mac/check.sh. Plain Python 3.9, nothing to install.

  check.py result result.json        what the self test saw, and what is wrong
  check.py inside <mounted dmg> <pff folder>   that the .dmg holds the app for both chips, signed, and nothing from PFF
  check.py ai draft-model.json block.json      puts another draft AI into a copy of the draft model
"""
import json
import subprocess
import sys
from pathlib import Path


def result(file):
    if not file.exists():
        return ['the app wrote no result']
    a = json.loads(file.read_text())
    r = a.get('result') or {}
    bad = [f'the test stopped: {a["failed"]}'] if 'failed' in a else []
    for name, s in r.get('screens', {}).items():
        if s['oops'] or s['errors'] or s['broken'] or s['wide'] > 0 or not isinstance(s['drawn'], (int, float)):
            bad.append(f'{name}: {json.dumps(s)}')
    # A click in the top bar has to reach the page, and one on the window buttons must not
    bad += [f'a click on {k} lands on {v}' for k, v in r.get('bar', {}).get('hits', {}).items() if (v == 'page') == (k == 'buttons')]
    for part, x in r.items():
        if isinstance(x, dict):
            bad += [f'{part}, {k}: {v}' for k, v in x.items() if isinstance(v, str) and v.startswith('not ')]
    if r.get('histories', {}).get('trouble'):
        bad.append(f'histories: {r["histories"]["trouble"]}')
    if r.get('simulations', {}).get('onPage'):
        bad.append(f'simulations ran on the page, not beside it: {r["simulations"]["onPage"]}')
    if r.get('errors'):
        bad.append(f'errors: {r["errors"]}')
    for k in ('data', 'search', 'table', 'latest', 'schedule', 'histories', 'draft', 'simulations', 'kept', 'bar', 'find'):
        print(f'{k}: {json.dumps(r.get(k), ensure_ascii=False)}')
    print('screens: ' + ', '.join(f'{k} {s["drawn"]} ms' for k, s in r.get('screens', {}).items()))
    return bad if r or bad else ['the result is empty']


def inside(mount, pff):
    app = mount / 'Player Tracker.app'
    program = app / 'Contents/MacOS/Player Tracker'
    run = lambda *a: subprocess.run(a, capture_output=True, text=True)
    chips = run('lipo', '-archs', str(program)).stdout.split()
    print('window:', sorted(p.name for p in mount.iterdir() if not p.name.startswith('.')), 'chips:', chips)
    bad = [] if sorted(chips) == ['arm64', 'x86_64'] else [f'chips: {chips}']
    signed = run('codesign', '--verify', '--strict', '--deep', str(app))
    if signed.returncode:
        bad.append(f'signature: {signed.stderr.strip()}')
    files = [p for p in app.rglob('*') if p.is_file()]
    print(f'{len(files)} files, {sum(p.stat().st_size for p in files) / 1e6:.1f} MB')
    # Nothing from PFF: no table, neither the draft model nor the class made from the PFF files, no file by a name of the PFF folder
    theirs = {p.name for p in pff.rglob('*.csv')}
    left = [str(p.relative_to(app)) for p in files if p.suffix == '.csv' or p.name in ('draft-model.json', 'class.json') or p.name in theirs or '/tracker/data' in str(p)]
    print('compared with', len(theirs), 'names of PFF tables')
    return bad + [f'PFF data inside: {left[:10]}'] * bool(left)


def ai(model, block):
    m = json.loads(model.read_text())
    m['ai'] = json.loads(block.read_text())
    model.write_text(json.dumps(m, separators=(',', ':')))
    print(f'draft AI of {block.name} in the copy {model}')
    return []


if __name__ == '__main__':
    what, *paths = sys.argv[1:]
    trouble = {'result': result, 'inside': inside, 'ai': ai}[what](*map(Path, paths))
    print('\n'.join(['TROUBLE:'] + trouble) if trouble else 'Fine.')
    sys.exit(bool(trouble) and what != 'result')
