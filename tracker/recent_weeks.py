"""Prints the weeks of a season to get from PFF again: python3 recent_weeks.py teams.json.gz [folders with saved week-N files]
Those with a game in the last 16 days, because PFF corrects its grades, and every other week that was played after its file was saved or has
none: without that, an update left out for three weeks would leave a hole for good. A bowl week runs for three weeks, so weeks are picked by
their games' dates and not by counting."""
import datetime
import gzip
import json
import os
import re
import sys

DAY = datetime.timedelta(days=1)


def recent(games, today, days=16, saved=None):
    """saved: week -> the day its file was saved. Without it only the last days count."""
    # one day of slack ahead: start times are in UTC
    first, end, last = (today - days * DAY).isoformat(), (today + DAY).isoformat(), {}
    for g in games:
        day = (g.get('start') or '')[:10]
        if g.get('week', -1) >= 0 and day and day <= end:
            last[g['week']] = max(day, last.get(g['week'], ''))
    # a week before the first saved one is a preseason nobody asked for
    late = lambda w: saved is not None and ((saved[w] - DAY).isoformat() <= last[w] if w in saved else w > min(saved, default=-1))
    return sorted(w for w in last if last[w] >= first or late(w))


def saved_weeks(folders):
    out = {}
    for f in folders:
        for name in os.listdir(f) if os.path.isdir(f) else []:
            m = re.match(r'week-(\d+)\.(json\.gz|json|csv)$', name)
            if m:
                w, day = int(m.group(1)), datetime.date.fromtimestamp(os.path.getmtime(os.path.join(f, name)))
                out[w] = max(day, out.get(w, day))
    return out


if __name__ == '__main__':
    d = json.load(gzip.open(sys.argv[1]))
    print(' '.join(map(str, recent(d.get('games') or [], datetime.date.today(), saved=saved_weeks(sys.argv[2:])))))
