"""Prints the weeks of a season that had a game in the last days: python3 recent_weeks.py teams.json.gz [days] [today]
A bowl week runs for three weeks, so weeks are picked by their games' dates and not by counting."""
import datetime
import gzip
import json
import sys


def recent(games, today, days=16):
    first = (today - datetime.timedelta(days=days)).isoformat()
    # one day of slack ahead: start times are in UTC
    last = (today + datetime.timedelta(days=1)).isoformat()
    return sorted({g['week'] for g in games if g.get('week', -1) >= 0 and first <= (g.get('start') or '')[:10] <= last})


if __name__ == '__main__':
    d = json.load(gzip.open(sys.argv[1]))
    day = datetime.date.fromisoformat(sys.argv[3]) if len(sys.argv) > 3 else datetime.date.today()
    print(' '.join(map(str, recent(d.get('games') or [], day, int(sys.argv[2]) if len(sys.argv) > 2 else 16))))
