"""The reading part of mac/check.sh. Plain Python 3.9, nothing to install.

  check.py result result.json        what the self test saw, and what is wrong
  check.py inside <mounted dmg> <pff folder>   that the .dmg holds the app for both chips, signed, and nothing from PFF
  check.py ai draft-model.json block.json      puts another draft AI into a copy of the draft model
  check.py headers <pff folder> headers.json   the columns of every PFF table and in how many rows each is filled, no player and no number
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
    print('window:', a.get('window'))
    if str(a.get('window')).endswith('alpha 0.0'):
        bad.append('macOS put the test window back on the screen. Nobody saw it, but the pictures of the window are empty')
    screens = r.get('screens', {})
    # Photos and logos come from the web. When some of them don't, that is the network. When a quarter doesn't, something is wrong here
    late = [p for s in screens.values() for p in s['broken'] if '/img/https' in p]
    if late:
        print(f'photos and logos that did not come from the web: {len(late)}, such as {late[0]}')
    network = len(late) < sum(s['pictures'] for s in screens.values()) / 4
    for name, s in screens.items():
        if network:
            s['broken'] = [p for p in s['broken'] if p not in late]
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
    for k in ('data', 'search', 'table', 'latest', 'schedule', 'histories', 'draft', 'counter', 'simulations', 'kept', 'bar', 'find'):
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



def headers(pff, out):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tracker'))
    import history
    tables = {}
    for league in ('ncaa-fbs', 'nfl'):
        for folder in sorted(p for p in (pff / league).iterdir() if p.is_dir()):
            seasons = sorted({p.name.split('.')[0] for p in folder.iterdir() if p.name[:4].isdigit()})
            path = history.newest(str(folder / seasons[-1])) if seasons else None
            try:
                rows = history.read_rows(path) if path else []
            except ValueError as e:                       # a few tables hold their rows one level deeper; the app doesn't use them
                print(f'{league}/{folder.name}: {e}')
                rows = []
            names = sorted({k for r in rows for k in r})
            tables[f'{league}/{folder.name}'] = {'season': seasons[-1:], 'seasons': len(seasons), 'rows': len(rows), 'columns': {k: sum(r.get(k) not in (None, '') for r in rows) for k in names}}
    out.write_text(json.dumps(tables, indent=1))
    print(f'{len(tables)} tables, {sum(len(t["columns"]) for t in tables.values())} columns: {out}')
    return []


if __name__ == '__main__':
    what, *paths = sys.argv[1:]
    trouble = {'result': result, 'inside': inside, 'ai': ai, 'headers': headers}[what](*map(Path, paths))
    print('\n'.join(['TROUBLE:'] + trouble) if trouble else 'Fine.')
    sys.exit(bool(trouble) and what != 'result')
