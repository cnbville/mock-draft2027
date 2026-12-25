"""Turns the PFF folder into the player tracker's data (search index, player histories, leaderboards).

  python3 tracker/history.py ~/Downloads/pff            writes to the Player Tracker app's folder (see home() below)
  options: --out DIR, --prospects app/data/prospects.json, --jobs N, --max-seconds N, --force

Reads both kinds of file the downloads hold (.csv and .json.gz); when a table has both, the newer one counts.
Only league-seasons whose files changed are read again, so a weekly run takes seconds. Standard library only,
Python 3.9 or newer (what macOS ships).

PFF data is licensed to the person who downloaded it. It stays on their computer: never commit the output.

Output (all JSON):
  meta.json               columns, teams, counts, build time, who declared or stays in college (by PFF id)
  index.json              one row per player (the search index)
  links.json              2027 prospect id -> PFF player id
  class.json              the mock draft's 2027 prospects in the shape of app/data/prospects.json, with their seasons
                          from PFF and, when draft-model.json is there, the PFF model's numbers (draft_model.py); also
                          how good each NFL team's starters are, by their PFF grades (nfl_level.py)
  s/<league>-<season>/    p00.json..p99.json (players by id % 100), lb-<group>.json (season totals), gm-<group>.json (single games,
                          a list of [week, team, opponent, home, date, own points, theirs, [[player, position, stats...]]]), sum.json
"""
import argparse
import csv
import datetime
import glob
import gzip
import hashlib
import json
import os
import re
import sys
import time
import unicodedata
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import draft_model  # noqa: E402
import nfl_level  # noqa: E402

VERSION = 4  # raise it when the output shape or the columns change: everything is then rebuilt
LEAGUES = {'fbs': ('ncaa-fbs', 'ncaa'), 'fcs': ('ncaa-fcs', 'ncaa'), 'nfl': ('nfl', 'nfl')}
BUCKETS = 100
BLOCKERS = {'T', 'G', 'C', 'TE', 'FB', 'HB'}

# Each group: label, season tables, weekly table, and columns (key, short label, full name, decimals, table, field).
# 'game' lists the columns kept for single games; those come from the group's first table.
def home():
    """Where the tracker keeps what it makes. Never the PFF folder: that one holds PFF's files and nothing else."""
    mac = '~/Library/Application Support/Player Tracker'
    return os.path.expanduser(os.environ.get('TRACKER_HOME') or (mac if sys.platform == 'darwin' else '~/.local/share/player-tracker'))


def cols(table, *rows):
    return [(k, s, n, d, table, f or k) for k, s, n, d, f in rows]


GROUPS = {
    'off': dict(label='Offense snaps', cols=cols(
        'offense_summary',
        ('grade', 'Off', 'PFF offense grade', 1, 'grades_offense'),
        ('snaps', 'Snaps', 'Offensive snaps', 0, 'snap_counts_total'),
        ('pass_snaps', 'Pass', 'Pass play snaps', 0, 'snap_counts_total_pass'),
        ('run_snaps', 'Run', 'Run play snaps', 0, 'snap_counts_total_run'),
        ('pen', 'Pen', 'Penalties', 0, 'penalties')),
        game=['grade', 'snaps', 'pen']),
    'pass': dict(label='Passing', cols=cols(
        'passing_summary',
        ('grade', 'Pass', 'PFF passing grade', 1, 'grades_pass'),
        ('db', 'DB', 'Dropbacks', 0, 'dropbacks'),
        ('cmp', 'Cmp', 'Completions', 0, 'completions'),
        ('att', 'Att', 'Attempts', 0, 'attempts'),
        ('cmp_pct', 'Cmp%', 'Completion percentage', 1, 'completion_percent'),
        ('yds', 'Yds', 'Passing yards', 0, 'yards'),
        ('ypa', 'YPA', 'Yards per attempt', 1, 'ypa'),
        ('td', 'TD', 'Passing touchdowns', 0, 'touchdowns'),
        ('int', 'Int', 'Interceptions', 0, 'interceptions'),
        ('btt', 'BTT', 'Big-time throws', 0, 'big_time_throws'),
        ('btt_pct', 'BTT%', 'Big-time throw rate', 1, 'btt_rate'),
        ('twp', 'TWP', 'Turnover-worthy plays', 0, 'turnover_worthy_plays'),
        ('twp_pct', 'TWP%', 'Turnover-worthy play rate', 1, 'twp_rate'),
        ('acc_pct', 'Acc%', 'Adjusted completion percentage', 1, 'accuracy_percent'),
        ('adot', 'aDOT', 'Average depth of target', 1, 'avg_depth_of_target'),
        ('ttt', 'TTT', 'Average time to throw, seconds', 2, 'avg_time_to_throw'),
        ('sk', 'Sk', 'Sacks taken', 0, 'sacks'),
        ('p2s', 'P2S%', 'Pressures that became sacks', 1, 'pressure_to_sack_rate'),
        ('rtg', 'Rtg', 'Passer rating', 1, 'qb_rating')) + cols(
        'passing_pressure',
        ('clean_grade', 'Clean', 'PFF passing grade from a clean pocket', 1, 'no_pressure_grades_pass'),
        ('press_grade', 'Pressured', 'PFF passing grade under pressure', 1, 'pressure_grades_pass'),
        ('press_ypa', 'Prs YPA', 'Yards per attempt under pressure', 1, 'pressure_ypa'),
        ('blitz_grade', 'Blitzed', 'PFF passing grade against the blitz', 1, 'blitz_grades_pass')) + cols(
        'passing_depth',
        ('deep_grade', 'Deep', 'PFF passing grade on throws of 20+ yards', 1, 'deep_grades_pass'),
        ('deep_att', 'Deep att', 'Attempts of 20+ yards', 0, 'deep_attempts'),
        ('deep_td', 'Deep TD', 'Touchdowns on throws of 20+ yards', 0, 'deep_touchdowns')),
        game=['grade', 'db', 'cmp', 'att', 'yds', 'ypa', 'td', 'int', 'btt', 'twp', 'adot', 'ttt', 'sk', 'rtg']),
    'rush': dict(label='Rushing', cols=cols(
        'rushing_summary',
        ('grade', 'Run', 'PFF rushing grade', 1, 'grades_run'),
        ('att', 'Att', 'Carries', 0, 'attempts'),
        ('yds', 'Yds', 'Rushing yards', 0, 'yards'),
        ('ypa', 'YPC', 'Yards per carry', 1, 'ypa'),
        ('td', 'TD', 'Rushing touchdowns', 0, 'touchdowns'),
        ('yaco', 'YCO', 'Yards after contact', 0, 'yards_after_contact'),
        ('yaco_att', 'YCO/A', 'Yards after contact per carry', 2, 'yco_attempt'),
        ('mtf', 'MTF', 'Missed tackles forced', 0, 'avoided_tackles'),
        ('elu', 'Elu', 'PFF elusive rating', 1, 'elusive_rating'),
        ('expl', '10+', 'Runs of 10 or more yards', 0, 'explosive'),
        ('brk_pct', 'Brk%', 'Share of yards on runs of 15+', 1, 'breakaway_percent'),
        ('fd', '1D', 'First downs', 0, 'first_downs'),
        ('fum', 'Fum', 'Fumbles', 0, 'fumbles'),
        ('long', 'Long', 'Longest run', 0, 'longest'),
        ('zone', 'Zone', 'Zone-scheme carries', 0, 'zone_attempts'),
        ('gap', 'Gap', 'Gap-scheme carries', 0, 'gap_attempts')),
        game=['grade', 'att', 'yds', 'ypa', 'td', 'yaco', 'mtf', 'expl', 'fum', 'long']),
    'rec': dict(label='Receiving', cols=cols(
        'receiving_summary',
        ('grade', 'Route', 'PFF receiving grade', 1, 'grades_pass_route'),
        ('routes', 'Routes', 'Routes run', 0, 'routes'),
        ('tgt', 'Tgt', 'Targets', 0, 'targets'),
        ('rec', 'Rec', 'Catches', 0, 'receptions'),
        ('yds', 'Yds', 'Receiving yards', 0, 'yards'),
        ('td', 'TD', 'Receiving touchdowns', 0, 'touchdowns'),
        ('yprr', 'YPRR', 'Yards per route run', 2, 'yprr'),
        ('ypr', 'YPR', 'Yards per catch', 1, 'yards_per_reception'),
        ('yac_rec', 'YAC/R', 'Yards after the catch per catch', 1, 'yards_after_catch_per_reception'),
        ('adot', 'aDOT', 'Average depth of target', 1, 'avg_depth_of_target'),
        ('catch_pct', 'Catch%', 'Targets caught', 1, 'caught_percent'),
        ('drop', 'Drop', 'Drops', 0, 'drops'),
        ('drop_pct', 'Drop%', 'Drop rate', 1, 'drop_rate'),
        ('ct_tgt', 'CT', 'Contested targets', 0, 'contested_targets'),
        ('ct_pct', 'CT%', 'Contested catch rate', 1, 'contested_catch_rate'),
        ('mtf', 'MTF', 'Missed tackles forced', 0, 'avoided_tackles'),
        ('slot_pct', 'Slot%', 'Snaps in the slot', 1, 'slot_rate'),
        ('wide_pct', 'Wide%', 'Snaps out wide', 1, 'wide_rate'),
        ('inline_pct', 'Inline%', 'Snaps inline', 1, 'inline_rate'),
        ('rtg', 'Rtg', 'Passer rating when targeted', 1, 'targeted_qb_rating')) + cols(
        'receiving_scheme',
        ('man_grade', 'Man', 'PFF receiving grade against man coverage', 1, 'man_grades_pass_route'),
        ('man_yprr', 'Man YPRR', 'Yards per route run against man', 2, 'man_yprr'),
        ('zone_grade', 'Zone', 'PFF receiving grade against zone coverage', 1, 'zone_grades_pass_route'),
        ('zone_yprr', 'Zone YPRR', 'Yards per route run against zone', 2, 'zone_yprr')) + cols(
        'receiving_depth',
        ('deep_tgt', 'Deep tgt', 'Targets of 20+ yards', 0, 'deep_targets'),
        ('deep_rec', 'Deep rec', 'Catches on throws of 20+ yards', 0, 'deep_receptions'),
        ('deep_yds', 'Deep yds', 'Yards on throws of 20+ yards', 0, 'deep_yards')),
        game=['grade', 'routes', 'tgt', 'rec', 'yds', 'td', 'yprr', 'adot', 'drop', 'ct_tgt', 'mtf']),
    'block': dict(label='Blocking', cols=cols(
        'offense_blocking',
        ('pb_grade', 'Pass blk', 'PFF pass-blocking grade', 1, 'grades_pass_block'),
        ('rb_grade', 'Run blk', 'PFF run-blocking grade', 1, 'grades_run_block'),
        ('pb_snaps', 'PB snaps', 'Pass-blocking snaps', 0, 'snap_counts_pass_block'),
        ('rb_snaps', 'RB snaps', 'Run-blocking snaps', 0, 'snap_counts_run_block'),
        ('prs', 'Prs', 'Pressures allowed', 0, 'pressures_allowed'),
        ('sk', 'Sk', 'Sacks allowed', 0, 'sacks_allowed'),
        ('hit', 'Hit', 'Hits allowed', 0, 'hits_allowed'),
        ('hur', 'Hur', 'Hurries allowed', 0, 'hurries_allowed'),
        ('pbe', 'PBE', 'PFF pass-blocking efficiency', 1, 'pbe'),
        ('pen', 'Pen', 'Penalties', 0, 'penalties'),
        ('lt', 'LT', 'Snaps at left tackle', 0, 'snap_counts_lt'),
        ('lg', 'LG', 'Snaps at left guard', 0, 'snap_counts_lg'),
        ('ce', 'C', 'Snaps at center', 0, 'snap_counts_ce'),
        ('rg', 'RG', 'Snaps at right guard', 0, 'snap_counts_rg'),
        ('rt', 'RT', 'Snaps at right tackle', 0, 'snap_counts_rt'),
        ('te', 'TE', 'Snaps at tight end', 0, 'snap_counts_te')) + cols(
        'offense_pass_blocking',
        ('tps_grade', 'TPS', 'PFF pass-blocking grade on true pass sets', 1, 'true_pass_set_grades_pass_block'),
        ('tps_pbe', 'TPS PBE', 'Pass-blocking efficiency on true pass sets', 1, 'true_pass_set_pbe')) + cols(
        'offense_run_blocking',
        ('zone_grade', 'Zone', 'PFF run-blocking grade, zone runs', 1, 'zone_grades_run_block'),
        ('gap_grade', 'Gap', 'PFF run-blocking grade, gap runs', 1, 'gap_grades_run_block')),
        game=['pb_grade', 'rb_grade', 'pb_snaps', 'rb_snaps', 'prs', 'sk', 'hit', 'hur', 'pen']),
    'def': dict(label='Defense', cols=cols(
        'defense_summary',
        ('grade', 'Def', 'PFF defense grade', 1, 'grades_defense'),
        ('snaps', 'Snaps', 'Defensive snaps', 0, 'snap_counts_defense'),
        ('rd_grade', 'Run D', 'PFF run-defense grade', 1, 'grades_run_defense'),
        ('pr_grade', 'Rush', 'PFF pass-rush grade', 1, 'grades_pass_rush_defense'),
        ('cov_grade', 'Cov', 'PFF coverage grade', 1, 'grades_coverage_defense'),
        ('tk_grade', 'Tkl', 'PFF tackling grade', 1, 'grades_tackle'),
        ('solo', 'Solo', 'Solo tackles', 0, 'tackles'),
        ('ast', 'Ast', 'Assisted tackles', 0, 'assists'),
        ('stop', 'Stop', 'Stops (tackles that are a loss for the offense)', 0, 'stops'),
        ('tfl', 'TFL', 'Tackles for loss', 0, 'tackles_for_loss'),
        ('mt', 'MT', 'Missed tackles', 0, 'missed_tackles'),
        ('mt_pct', 'MT%', 'Missed tackle rate', 1, 'missed_tackle_rate'),
        ('prs', 'Prs', 'Total pressures', 0, 'total_pressures'),
        ('sk', 'Sk', 'Sacks (PFF counts shared sacks in full)', 0, 'sacks'),
        ('hit', 'Hit', 'Quarterback hits', 0, 'hits'),
        ('hur', 'Hur', 'Hurries', 0, 'hurries'),
        ('ff', 'FF', 'Forced fumbles', 0, 'forced_fumbles'),
        ('tgt', 'Tgt', 'Targets in coverage', 0, 'targets'),
        ('rec', 'Rec', 'Catches allowed', 0, 'receptions'),
        ('yds', 'Yds', 'Yards allowed in coverage', 0, 'yards'),
        ('td', 'TD', 'Touchdowns allowed', 0, 'touchdowns'),
        ('int', 'Int', 'Interceptions', 0, 'interceptions'),
        ('pbu', 'PBU', 'Pass breakups', 0, 'pass_break_ups'),
        ('rtg', 'Rtg', 'Passer rating allowed', 1, 'qb_rating_against'),
        ('pr_snaps', 'PR snaps', 'Pass-rush snaps', 0, 'snap_counts_pass_rush'),
        ('cov_snaps', 'Cov snaps', 'Coverage snaps', 0, 'snap_counts_coverage'),
        ('dl', 'DL', 'Snaps on the defensive line', 0, 'snap_counts_dl'),
        ('box', 'Box', 'Snaps in the box', 0, 'snap_counts_box'),
        ('slot', 'Slot', 'Snaps in the slot', 0, 'snap_counts_slot'),
        ('wide', 'Corner', 'Snaps at outside corner', 0, 'snap_counts_corner'),
        ('deep', 'Deep', 'Snaps at free safety', 0, 'snap_counts_fs')) + cols(
        'defense_pass_rush',
        ('win_pct', 'Win%', 'Pass-rush win rate', 1, 'pass_rush_win_rate'),
        ('prp', 'PRP', 'PFF pass-rush productivity', 1, 'prp'),
        ('tps_grade', 'TPS', 'PFF pass-rush grade on true pass sets', 1, 'true_pass_set_grades_pass_rush_defense')) + cols(
        'defense_run',
        ('stop_pct', 'Stop%', 'Run stop rate', 1, 'stop_percent')) + cols(
        'defense_coverage',
        ('ycs', 'Y/CS', 'Yards allowed per coverage snap', 2, 'yards_per_coverage_snap'),
        ('finc_pct', 'FInc%', 'Forced incompletion rate', 1, 'forced_incompletion_rate')) + cols(
        'defense_coverage_scheme',
        ('man_grade', 'Man', 'PFF coverage grade in man', 1, 'man_grades_coverage_defense'),
        ('zone_grade', 'Zone', 'PFF coverage grade in zone', 1, 'zone_grades_coverage_defense')),
        game=['grade', 'snaps', 'rd_grade', 'pr_grade', 'cov_grade', 'solo', 'ast', 'stop', 'tfl', 'mt', 'prs', 'sk', 'ff',
              'tgt', 'rec', 'yds', 'td', 'int', 'pbu']),
    'kick': dict(label='Field goals', cols=cols(
        'field_goal_summary',
        ('grade', 'FG', 'PFF field goal grade', 1, 'grades_fgep_kicker'),
        ('fgm', 'FGM', 'Field goals made', 0, 'total_made'),
        ('fga', 'FGA', 'Field goals tried', 0, 'total_attempts'),
        ('fg_pct', 'FG%', 'Field goal percentage', 1, 'total_percent'),
        ('m40', '40-49 M', 'Made from 40-49', 0, 'forty_made'),
        ('a40', '40-49 A', 'Tried from 40-49', 0, 'forty_attempts'),
        ('m50', '50+ M', 'Made from 50+', 0, 'fifty_made'),
        ('a50', '50+ A', 'Tried from 50+', 0, 'fifty_attempts'),
        ('xpm', 'XPM', 'Extra points made', 0, 'pat_made'),
        ('xpa', 'XPA', 'Extra points tried', 0, 'pat_attempts')) + cols(
        'kickoff_summary',
        ('ko_grade', 'KO', 'PFF kickoff grade', 1, 'grades_kickoff_kicker'),
        ('ko', 'Kickoffs', 'Kickoffs', 0, 'attempts'),
        ('ko_tb', 'TB', 'Kickoff touchbacks', 0, 'touchbacks')),
        game=['grade', 'fgm', 'fga', 'm50', 'a50', 'xpm', 'xpa']),
    'punt': dict(label='Punting', cols=cols(
        'punting_summary',
        ('grade', 'Punt', 'PFF punting grade', 1, 'grades_punter'),
        ('att', 'Punts', 'Punts', 0, 'attempts'),
        ('avg', 'Avg', 'Yards per punt', 1, 'average_yards_per_attempt'),
        ('net', 'Net', 'Net yards per punt', 1, 'average_net_yards'),
        ('hang', 'Hang', 'Average hang time, seconds', 2, 'average_hangtime'),
        ('in20', 'In 20', 'Punts inside the 20', 0, 'inside_twenties'),
        ('tb', 'TB', 'Touchbacks', 0, 'touchbacks'),
        ('long', 'Long', 'Longest punt', 0, 'long')),
        game=['grade', 'att', 'avg', 'net', 'hang', 'in20', 'tb', 'long']),
    'ret': dict(label='Returns', cols=cols(
        'return_summary',
        ('grade', 'Ret', 'PFF return grade', 1, 'grades_return'),
        ('kr', 'KR', 'Kick returns', 0, 'kickoff_attempts'),
        ('kr_yds', 'KR yds', 'Kick return yards', 0, 'kickoff_yards'),
        ('kr_avg', 'KR avg', 'Yards per kick return', 1, 'kickoff_ypa'),
        ('kr_td', 'KR TD', 'Kick return touchdowns', 0, 'kickoff_touchdowns'),
        ('pr', 'PR', 'Punt returns', 0, 'punt_attempts'),
        ('pr_yds', 'PR yds', 'Punt return yards', 0, 'punt_yards'),
        ('pr_avg', 'PR avg', 'Yards per punt return', 1, 'punt_ypa'),
        ('pr_td', 'PR TD', 'Punt return touchdowns', 0, 'punt_touchdowns')),
        game=['grade', 'kr', 'kr_yds', 'kr_td', 'pr', 'pr_yds', 'pr_td']),
    'st': dict(label='Special teams', cols=cols(
        'special_summary',
        ('grade', 'ST', 'PFF special teams grade', 1, 'grades_misc_st'),
        ('solo', 'Solo', 'Special teams tackles', 0, 'tackles'),
        ('ast', 'Ast', 'Special teams assists', 0, 'assists'),
        ('mt', 'MT', 'Special teams missed tackles', 0, 'missed_tackles'),
        ('kc', 'KO cov', 'Kickoff coverage snaps', 0, 'snap_counts_kickoff'),
        ('pc', 'Punt cov', 'Punt coverage snaps', 0, 'snap_counts_punt_coverage'),
        ('kr', 'KO ret', 'Kick return snaps', 0, 'snap_counts_kickoff_return'),
        ('pr', 'Punt ret', 'Punt return snaps', 0, 'snap_counts_punt_return')),
        game=[]),
}
# A row only counts for a group when one of these is above zero (every offensive player has a blocking row, and so on).
NEEDS = {'pass': ('db', 'att'), 'rush': ('att',), 'rec': ('routes', 'tgt'), 'block': ('pb_snaps', 'rb_snaps'),
         'def': ('snaps',), 'off': ('snaps',), 'kick': ('fga', 'xpa', 'ko'), 'punt': ('att',), 'ret': ('kr', 'pr'),
         'st': ('kc', 'pc', 'kr', 'pr', 'solo', 'ast')}
MAIN = {g: s['cols'][0][4] for g, s in GROUPS.items()}
TABLES = sorted({c[4] for s in GROUPS.values() for c in s['cols']})
WEEKLY = sorted({MAIN[g] for g, s in GROUPS.items() if s['game']})


def candidates(base):
    return [p for p in (base + '.json.gz', base + '.json', base + '.csv') if os.path.exists(p)]


def newest(base):
    c = candidates(base)
    return max(c, key=os.path.getmtime) if c else None


def read_rows(path):
    """The table in a PFF file as a list of dicts. Raises ValueError when the file is damaged."""
    if not path:
        return []
    if path.endswith('.csv'):
        with open(path, encoding='utf-8-sig', newline='') as f:
            text = f.read()
        if text.lstrip()[:1] == '<':
            raise ValueError('a web page, not a table')
        return list(csv.DictReader(text.splitlines()))
    try:
        with (gzip.open(path) if path.endswith('.gz') else open(path, 'rb')) as f:
            d = json.loads(f.read())
    except (OSError, EOFError, ValueError) as e:
        raise ValueError('cannot be read (%s)' % type(e).__name__)
    lists = [v for v in d.values() if isinstance(v, list)] if isinstance(d, dict) else []
    if not lists:
        raise ValueError('no table inside')
    return max(lists, key=len)


def number(v, decimals):
    if v is None or v == '':
        return None
    try:
        v = round(float(v), decimals)
    except (TypeError, ValueError):
        return None
    if v != v:
        return None
    return int(v) if v == int(v) else v


def whole(v):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return None


def load_json(path, default=None):
    if not os.path.exists(path):
        return default
    try:
        with (gzip.open(path) if path.endswith('.gz') else open(path, 'rb')) as f:
            return json.loads(f.read())
    except (OSError, EOFError, ValueError):
        return default


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    os.replace(tmp, path)


def source_files(root, lg, season):
    folder, league = LEAGUES[lg]
    files = [newest('%s/%s/%s/%d' % (root, folder, t, season)) for t in TABLES]
    for t in WEEKLY:
        weeks = {re.sub(r'\.(json\.gz|json|csv)$', '', p) for p in glob.glob('%s/weekly/%s/%s/%d/week-*' % (root, folder, t, season))
                 if re.search(r'week-\d+\.(json\.gz|json|csv)$', p)}
        files += [newest(w) for w in weeks]
    extras = '%s/extras/%s/%d/' % (root, league, season)
    files += [p for p in [extras + 'teams.json.gz'] + glob.glob(extras + 'games/week-*.json.gz') if os.path.exists(p)]
    return sorted(f for f in files if f)


def signature(root, files):
    d = hashlib.sha1(str(VERSION).encode())
    for p in files:
        s = os.stat(p)
        d.update(('%s|%d|%d\n' % (os.path.relpath(p, root), s.st_size, int(s.st_mtime))).encode())
    return d.hexdigest()


def is_allstar(team):
    return any('all star' in (g.get('name') or '').lower() for g in team.get('groups') or [])


def us_day(start):
    """The day a game was played in the US. PFF's times are UTC, so an evening kickoff carries the next day's date there."""
    try:
        return (datetime.datetime.strptime(start[:19], '%Y-%m-%dT%H:%M:%S') - datetime.timedelta(hours=5)).strftime('%Y-%m-%d')
    except (TypeError, ValueError):
        return (start or '')[:10]


def schedule(root, league, season):
    """(week, team id) -> [opponent id, home 1/0, date, own points, their points]; and the season's teams."""
    base = '%s/extras/%s/%d/' % (root, league, season)
    d = load_json(base + 'teams.json.gz', {}) or {}
    games = {g['id']: g for g in d.get('games') or [] if g.get('id')}
    for p in glob.glob(base + 'games/week-*.json.gz'):
        for g in (load_json(p, {}) or {}).get('games') or []:
            if g.get('id'):
                games[g['id']] = g
    out = {}
    for g in games.values():
        h, a, sc = g.get('home_franchise_id'), g.get('away_franchise_id'), g.get('score') or {}
        hs, as_, day = sc.get('home_team'), sc.get('away_team'), us_day(g.get('start'))
        out[g['week'], h] = [a, 1, day, hs, as_]
        out[g['week'], a] = [h, 0, day, as_, hs]
    return out, {t['franchise_id']: t for t in d.get('teams') or []}


def pick(rows_by_table, g, keys=None):
    """One group's values for one player, in column order; None when he has nothing there."""
    vals = {}
    for k, _, _, dec, table, field in GROUPS[g]['cols']:
        if keys is not None and k not in keys:
            continue
        r = rows_by_table.get(table)
        vals[k] = number(r.get(field), dec) if r else None
    if not any(vals.get(k) for k in NEEDS[g]):
        return None
    return list(vals.values())


def build_season(root, out, lg, season):
    """Reads one league-season and writes its files. Returns the problems found."""
    folder, league = LEAGUES[lg]
    files = source_files(root, lg, season)
    sig, problems = signature(root, files), []

    def rows(base):
        p = newest(base)
        try:
            return read_rows(p)
        except ValueError as e:
            problems.append('%s: %s' % (os.path.relpath(p, root), e))
            return []

    sched, teams = schedule(root, league, season)
    allstar = {i for i, t in teams.items() if is_allstar(t)}
    players = defaultdict(dict)      # id -> {table: row}
    for t in TABLES:
        for r in rows('%s/%s/%s/%d' % (root, folder, t, season)):
            i = whole(r.get('player_id'))
            if i:
                players[i][t] = r

    games, played = defaultdict(lambda: defaultdict(dict)), defaultdict(dict)   # id -> week -> {group: values}, id -> {week: team}
    late = {}                        # id -> newest weekly row: names him when a season file is older than the weekly ones
    for g, spec in GROUPS.items():
        if not spec['game']:
            continue
        keys = set(spec['game'])
        weeks = {whole(re.search(r'week-(\d+)\.', p).group(1)) for p in glob.glob('%s/weekly/%s/%s/%d/week-*.*' % (root, folder, MAIN[g], season))
                 if re.search(r'week-\d+\.', p)}
        for w in sorted(weeks):
            for r in rows('%s/weekly/%s/%s/%d/week-%d' % (root, folder, MAIN[g], season, w)):
                i, f = whole(r.get('player_id')), whole(r.get('franchise_id'))
                if not i or (g == 'block' and r.get('position') not in BLOCKERS):
                    continue
                v = pick({MAIN[g]: r}, g, keys)
                if v is None:
                    continue
                games[i][w][g] = v
                if f:
                    played[i][w] = f
                if i not in late or w >= late[i][0]:
                    late[i] = (w, r)

    buckets, boards, single, summary = defaultdict(dict), defaultdict(list), defaultdict(lambda: defaultdict(list)), []
    for i in sorted(set(players) | set(games)):
        tabs = players.get(i, {})
        meta = [tabs[t] for t in ('offense_summary', 'defense_summary', 'special_summary') if t in tabs] + list(tabs.values())
        if i in late:
            meta.append(late[i][1])
        def first(key):
            return next((r[key] for r in meta if r.get(key) not in (None, '')), None)
        # Position: where he played most, offense or defense, before the special teams listing.
        snaps = {t: number((tabs.get(t) or {}).get(f), 0) or 0 for t, f in
                 (('offense_summary', 'snap_counts_total'), ('defense_summary', 'snap_counts_defense'))}
        top = max(snaps, key=snaps.get)
        pos = (tabs[top].get('position') if snaps[top] else None) or first('position') or ''
        order = []
        for w in sorted(played[i]):
            if played[i][w] not in order:
                order.append(played[i][w])
        season_team = whole(first('franchise_id'))
        # PFF relabels a player's whole season with his all-star team, so his school comes from the weekly files.
        real = [f for f in order if f not in allstar] or ([season_team] if season_team else [])
        star = season_team if season_team in allstar else next((f for f in order if f in allstar), None)
        stats = {g: v for g in GROUPS if not (g == 'block' and pos not in BLOCKERS) for v in [pick(tabs, g)] if v}
        gp = max([whole(r.get('player_game_count')) or 0 for r in tabs.values()] or [0])
        only_star = bool(real) and all(f in allstar for f in real)
        line = {'t': real, 'pos': pos, 'g': gp or len(played[i]), 'n': first('jersey_number'), 's': stats}
        if star:
            line['star'] = star
        if only_star:
            line['only'] = 1
        if games.get(i):
            line['w'] = [[w, played[i].get(w)] + (sched.get((w, played[i].get(w))) or [None, None, None, None, None])
                         + [games[i][w]] for w in sorted(games[i])]
            for w, by_group in games[i].items():
                for g, v in by_group.items():
                    single[g][w, played[i].get(w)].append([i, pos] + v)
        buckets[i % BUCKETS][i] = line
        total = snaps['offense_summary'] + snaps['defense_summary']
        # His grade on the side of the ball he played most. A kicker or punter has only his kicking, a long snapper his special teams
        grade = (stats.get('off') if snaps['offense_summary'] >= snaps['defense_summary'] else stats.get('def')) or stats.get({'K': 'kick', 'P': 'punt', 'LS': 'st'}.get(pos)) or [None]
        summary.append([i, first('player'), pos, real[-1] if real else None, total, grade[0], 1 if only_star else 0,
                        whole(first('draft_season')), whole(first('eligible_season')), real])
        if not only_star:
            for g, v in stats.items():
                boards[g].append([i, real[-1] if real else None, pos, line['g']] + v)

    d = '%s/s/%s-%d/' % (out, lg, season)
    for b in range(BUCKETS):
        write_json(d + 'p%02d.json' % b, buckets.get(b, {}))
    for g in GROUPS:
        write_json(d + 'lb-%s.json' % g, boards.get(g, []))
        if GROUPS[g]['game']:
            write_json(d + 'gm-%s.json' % g, [[w, f] + (sched.get((w, f)) or [None, None, None, None, None]) + [single[g][w, f]]
                                              for w, f in sorted(single[g], key=lambda k: (k[0], k[1] or 0))])
    tm = {i: team_info(t, league) for i, t in teams.items()}
    write_json(d + 'sum.json', {'sig': sig, 'players': summary, 'teams': tm, 'problems': problems, 'weeks': sorted(
        {w for i in games for w in games[i]}), 'through': last_day(games, played, sched)})
    return problems


def last_day(games, played, sched):
    days = {sched[w, f][2] for i in games for w, f in played[i].items() if (w, f) in sched}
    return max(days or [''])


TIERS = {'FBS', 'FCS', 'Power Four', 'Power Five', 'Group of Six', 'Group of Five'}


def team_info(t, league):
    """What the app shows of a team. PFF names its groups: the level, the conference, then any division. The NFL's division is kept
    ('AFC East'); in college it is the conference. tier: 2 power conference (as PFF counts them that season), 1 other FBS, 0 the rest."""
    groups = [g.get('name') for g in t.get('groups') or [] if g.get('name')]
    confs = [g for g in groups if g not in TIERS and not g.startswith('NCAA ')]
    tier = 2 if any(g.startswith('Power') for g in groups) else 1 if 'FBS' in groups else 0
    city, nick = t.get('city') or '', t.get('nickname') or ''
    name = ('%s %s' % (city, nick)).strip() if league == 'nfl' or is_allstar(t) else city or nick
    return {'name': name, 'nick': nick, 'abbr': t.get('display_abbreviation') or t.get('abbreviation') or '',
            'c1': t.get('primary_color'), 'c2': t.get('secondary_color'), 'conf': (confs or [''])[-1 if league == 'nfl' else 0], 'tier': tier,
            'star': 1 if is_allstar(t) else 0}


def norm(s):
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().lower()
    s = re.sub(r"[.'`]", '', s)
    s = re.sub(r'[^a-z0-9]+', ' ', s)
    return re.sub(r'\b(jr|sr|ii|iii|iv|v)\b', '', s).strip().replace('  ', ' ')


# Prospect position -> PFF positions that can be the same player
SAME_POS = {'OL': 'T G C', 'DL': 'DI ED LB', 'DB': 'CB S LB', 'QB': 'QB', 'RB': 'HB FB', 'WR': 'WR', 'TE': 'TE FB', 'OT': 'T G C', 'IOL': 'G C T', 'EDGE': 'ED DI LB', 'DT': 'DI ED',
            'LB': 'LB ED S', 'CB': 'CB S', 'S': 'S CB LB', 'K': 'K P', 'P': 'P K', 'LS': 'LS'}


def link_prospects(prospects, people, teams):
    """2027 prospect id -> PFF id, by name, position and school. An unclear match is left out."""
    by_name = defaultdict(list)
    for i, p in people.items():
        by_name[norm(p['name'])].append(p)
    latest = max((p['last'] for p in people.values() if p['college']), default=0)
    links = {}
    for q in prospects:
        ok = SAME_POS.get(q['group'], '').split()
        c = [p for p in by_name.get(norm(q['name']), []) if p['college'] and p['last'] >= latest - 1 and p['pos'] in ok]
        school = norm(q['school'])
        same = [p for p in c if school in {norm(teams.get(f, {}).get('name')) for f in p['schools']}]
        hit = same if len(same) == 1 else c if len(c) == 1 and not same else []
        if hit:
            links[q['id']] = hit[0]['id']
    return links


# The mock draft's stat name -> (stat group, column) here
DRAFT_STATS = {'pass_comp': ('pass', 'cmp'), 'pass_att': ('pass', 'att'), 'pass_yds': ('pass', 'yds'), 'pass_td': ('pass', 'td'),
               'pass_int': ('pass', 'int'), 'sacked': ('pass', 'sk'), 'rush_att': ('rush', 'att'), 'rush_yds': ('rush', 'yds'),
               'rush_td': ('rush', 'td'), 'targets': ('rec', 'tgt'), 'rec': ('rec', 'rec'), 'rec_yds': ('rec', 'yds'), 'rec_td': ('rec', 'td'),
               'sacks': ('def', 'sk'), 'ints': ('def', 'int'), 'pbu': ('def', 'pbu'), 'ff': ('def', 'ff'), 'fg_made': ('kick', 'fgm'),
               'fga': ('kick', 'fga')}
# PFF's own numbers, for what the free data never had: snaps, grades, pressures, tackles, coverage, line play, punts. Blank when missing.
PFF_STATS = {'pb_grade': ('block', 'pb_grade'), 'rb_grade': ('block', 'rb_grade'), 'pb_snaps': ('block', 'pb_snaps'), 'prs_allowed': ('block', 'prs'),
             'sk_allowed': ('block', 'sk'), 'solo': ('def', 'solo'), 'ast': ('def', 'ast'), 'stops': ('def', 'stop'), 'prs': ('def', 'prs'),
             'cov_tgt': ('def', 'tgt'), 'cov_rec': ('def', 'rec'), 'cov_rtg': ('def', 'rtg'), 'punts': ('punt', 'att'), 'punt_avg': ('punt', 'avg'),
             'punt_net': ('punt', 'net')}
SIDE = {**dict.fromkeys(('EDGE', 'DT', 'LB', 'CB', 'S'), 'def'), 'K': 'kick', 'P': 'punt'}      # whose snaps and grade count; the rest is offense


def draft_class(out, links, people, teams):
    """The linked prospects' college seasons, so the mock draft can show PFF's numbers. The free play-by-play it is
    built on misses many touchdowns, pass breakups and forced fumbles."""
    of = {i: q for q, i in links.items()}
    seasons = defaultdict(set)
    for i in of:
        for lg in ('fbs', 'fcs'):
            for y in people[i]['where'].get(lg, []):
                seasons[lg, y].add(i)
    column = lambda g, col: [c[0] for c in GROUPS[g]['cols']].index(col) + 4 if col in [c[0] for c in GROUPS[g]['cols']] else None
    at = {k: column(*x) for k, x in {**DRAFT_STATS, **PFF_STATS}.items()}
    res = defaultdict(list)
    for (lg, y), ids in sorted(seasons.items(), key=lambda x: (x[0][1], x[0][0])):
        rows, total, team_games = {}, defaultdict(float), defaultdict(int)
        for g in sorted({g for g, _ in [*DRAFT_STATS.values(), *PFF_STATS.values()]} | {'off'}):
            for r in load_json('%s/s/%s-%d/lb-%s.json' % (out, lg, y, g), []) or []:
                for k in ('rec_yds', 'rec_td', 'rush_yds', 'sacks'):
                    if DRAFT_STATS[k][0] == g:
                        total[r[1], k] += r[at[k]] or 0
                team_games[r[1]] = max(team_games[r[1]], r[3])
                if r[0] in ids:
                    s = rows.setdefault(r[0], {'season': y, 'team': teams.get(r[1], {}).get('name', ''), 'f': r[1], 'games': r[3]})
                    for k, (kg, _) in DRAFT_STATS.items():
                        if kg == g:
                            s[k] = r[at[k]] or 0
                    s.update({k: r[at[k]] for k, (kg, _) in PFF_STATS.items() if kg == g and r[at[k]] is not None})
                    if g in ('off', 'def', 'kick', 'punt'):
                        s.setdefault('side', {})[g] = [r[c] if c else None for c in (column(g, 'snaps'), column(g, 'grade'))]
        for i, s in rows.items():
            for k in DRAFT_STATS:
                s.setdefault(k, 0)
            f = s.pop('f')
            s['team_games'] = team_games[f]
            part = lambda k: s[k] / total[f, k] if total[f, k] else 0
            yards = total[f, 'rec_yds'] + total[f, 'rush_yds']
            s['fg_missed'] = s.pop('fga') - s['fg_made']
            s['sh_dominator'] = round((part('rec_yds') + part('rec_td')) / 2, 3)
            s['sh_scrimmage'] = round((s['rec_yds'] + s['rush_yds']) / yards, 3) if yards else 0
            s['sh_sacks'] = round(part('sacks'), 3)
            res[of[i]].append(s)
    return res


def write_class(root, out, prospects, app_data, people, teams):
    """class.json. Returns the links of the players in it, and what each college player has said he does after the season."""
    everyone = load_json(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'class-2027.json.gz'), []) or []
    known = {p['id'] for p in prospects}
    links = link_prospects(prospects + [p for p in everyone if p['id'] not in known], people, teams)
    # A public board can use a short first name: look him up again by the name on his roster.
    links.update(link_prospects([p for p in everyone if p['id'] in known and p['id'] not in links], people, teams))
    said = {links[p['id']]: [p['decision'][k] for k in ('status', 'date', 'source')] for p in everyone if p.get('decision') and p['id'] in links}
    pool = draft_model.build(root, out, app_data, links)
    modelled = pool is not None
    pool = pool or prospects
    links = {p['id']: links[p['id']] for p in pool if p['id'] in links}
    seasons = draft_class(out, links, people, teams)
    for p in pool:
        own = seasons.get(p['id'])
        if own:
            elo = {s['season']: s.get('opp_elo') for s in p.get('seasons') or []}
            for s in own:
                s['opp_elo'] = elo.get(s['season'])
                s['snaps'], s['grade'] = s.pop('side', {}).get(SIDE.get(p['group'], 'off'), (None, None))
            p['seasons'] = own
            p['flags'] = draft_model.flags(p)
            for s in own:
                del s['team_games']
        p['pff'] = bool(own)
    info = (load_json(out + '/draft-model.json') or {}) if modelled else {}
    nfl = {t: x.get('needs') or {} for t, x in ((load_json(app_data + '/teams.json') or {}).get('teams') or {}).items()}
    last = max([int(p[-13:-9]) for p in glob.glob(out + '/s/nfl-*/sum.json')] or [0])
    write_json(out + '/class.json', {'built': time.strftime('%Y-%m-%d %H:%M'), 'model': {k: info.get(k) for k in ('built', 'report', 'ai')} if modelled else None, 'prospects': pool,
                                     'nfl': nfl_level.for_teams(out + '/s', nfl, last) if nfl and last else None})
    return links, said


def combine(root, out, prospects_path):
    people, teams, seasons, problems = {}, {'ncaa': {}, 'nfl': {}}, [], []
    folders = []
    for lg in LEAGUES:
        for p in glob.glob('%s/s/%s-*/sum.json' % (out, lg)):
            folders.append((int(re.search(r'-(\d{4})/sum\.json$', p.replace(os.sep, '/')).group(1)), lg, p))
    for season, lg, path in sorted(folders):          # oldest first: the newest name, team and position win
        d = load_json(path)
        league = LEAGUES[lg][1]
        for f, t in d['teams'].items():           # confs: [first season, conference, tier] each time it changed
            past, now = teams[league].get(int(f), {}).get('confs', []), [t.pop('conf'), t.pop('tier')]
            teams[league][int(f)] = {**t, 'confs': past if past and past[-1][1:] == now else past + [[season] + now]}
        problems += d['problems']
        seasons.append({'lg': lg, 'season': season, 'players': len(d['players']), 'through': d['through'], 'weeks': d['weeks']})
        for i, name, pos, team, snaps, grade, star, draft, elig, played_for in d['players']:
            p = people.setdefault(i, {'id': i, 'name': name, 'pos': pos, 'where': {}, 'snaps': 0, 'schools': set(), 'college': False,
                                      'team': None, 'nfl': None, 'last': 0, 'draft': None, 'elig': None, 'grade': None, 'stops': ([], [])})
            p['where'].setdefault(lg, []).append(season)
            p['snaps'] += snaps
            p['name'], p['last'] = name or p['name'], season
            p['pos'] = pos or p['pos']
            p['draft'], p['elig'] = draft or p['draft'], elig or p['elig']
            if grade is not None and not star:
                p['grade'] = grade
            stops = p['stops'][lg == 'nfl']
            if not star and (not stops or [stops[-1][1]] != played_for):
                stops += [[season, f] for f in played_for]
            if lg == 'nfl':
                p['nfl'] = team
            else:
                p['college'] = True
                if not star or p['team'] is None:
                    p['team'] = team
                if not star:
                    p['schools'].add(team)
    index = [[p['id'], p['name'], p['pos'], p['team'], p['nfl'], p['where'].get('fbs', []), p['where'].get('fcs', []),
              p['where'].get('nfl', []), p['snaps'], p['grade'], p['draft'], p['elig']]
             + ([[s if len(s) > 1 else 0 for s in p['stops']]] if max(map(len, p['stops'])) > 1 else [])     # only for who changed teams
             for p in people.values() if p['name']]
    index.sort(key=lambda r: -r[8])
    write_json(out + '/index.json', index)
    links, said = write_class(root, out, load_json(prospects_path, []) or [], os.path.dirname(prospects_path), people, teams['ncaa']) if prospects_path else ({}, {})
    write_json(out + '/links.json', links)
    write_json(out + '/meta.json', {
        'version': VERSION, 'built': time.strftime('%Y-%m-%d %H:%M'), 'buckets': BUCKETS, 'players': len(index), 'seasons': seasons,
        'groups': {g: {'label': s['label'], 'cols': [list(c[:4]) for c in s['cols']], 'game': [c[0] for c in s['cols'] if c[0] in s['game']]}
                   for g, s in GROUPS.items()},
        'teams': teams, 'decisions': said, 'problems': problems, 'recipe': recipe(out, prospects_path)})
    return len(index), len(links), problems


def recipe(out, prospects_path):
    """A stamp of what class.json is made from besides the PFF files: the model, the code, the players, the public boards and the NFL teams'
    starters. Not by the files' dates: a new version of the app can hold files older than the class on this computer."""
    here, app_data = os.path.dirname(os.path.abspath(__file__)), os.path.dirname(prospects_path or '')
    d = hashlib.sha1()
    for p in ([out + '/draft-model.json'] + [os.path.join(here, f) for f in ('history.py', 'draft_model.py', 'draft_features.py', 'nfl_level.py', 'class-2027.json.gz')]
              + [prospects_path or ''] + [os.path.join(app_data, f) for f in ('meta.json', 'value_chart.json', 'combine_pct.json', 'teams.json')]):
        if os.path.isfile(p):
            with open(p, 'rb') as f:
                d.update(hashlib.sha1(f.read()).digest())
        d.update(b'|')
    return d.hexdigest()


def main(argv=None):
    a = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    a.add_argument('root')
    a.add_argument('--out')
    a.add_argument('--prospects', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'data', 'prospects.json'))
    a.add_argument('--jobs', type=int, default=min(4, os.cpu_count() or 1))
    a.add_argument('--max-seconds', type=float, default=0, help='stop starting new seasons after this long; run again to go on')
    a.add_argument('--force', action='store_true')
    o = a.parse_args(argv)
    root = os.path.abspath(os.path.expanduser(o.root))
    out = os.path.abspath(os.path.expanduser(o.out or home() + '/data'))
    start, todo = time.time(), []
    for lg, (folder, _) in LEAGUES.items():
        years = {int(m.group(1)) for p in glob.glob('%s/%s/*/*' % (root, folder)) + glob.glob('%s/weekly/%s/*/*' % (root, folder))
                 for m in [re.match(r'(\d{4})(\.|$)', os.path.basename(p))] if m}
        for y in sorted(years, reverse=True):
            old = load_json('%s/s/%s-%d/sum.json' % (out, lg, y)) or {}
            if o.force or old.get('sig') != signature(root, source_files(root, lg, y)):
                todo.append((lg, y))
    made = load_json(out + '/meta.json') or {}
    if not todo and made.get('version') == VERSION and made.get('recipe') == recipe(out, o.prospects):
        print('Nothing new since the last update.')
        return 0
    if not todo and not glob.glob(out + '/s/*/sum.json'):
        print('No PFF tables found in %s' % root)
        return 1
    print('%d league-seasons to read.' % len(todo), flush=True)
    left = list(todo)
    with ProcessPoolExecutor(max_workers=max(1, o.jobs)) as ex:
        running = {}
        while left or running:
            while left and len(running) < o.jobs and not (o.max_seconds and time.time() - start > o.max_seconds):
                job = left.pop(0)
                running[ex.submit(build_season, root, out, *job)] = job
            if not running:
                break
            f = next(as_completed(running))
            lg, y = running.pop(f)
            f.result()
            print('  %s %d done (%ds)' % (lg.upper(), y, time.time() - start), flush=True)
    if left:
        print('%d still to read. Run it again.' % len(left))
        return 2
    n, linked, problems = combine(root, out, o.prospects)
    print('%d players, %d linked to the 2027 draft class. %ds.' % (n, linked, time.time() - start))
    for p in problems:
        print('  Skipped a damaged file: ' + p)
    return 0


if __name__ == '__main__':
    sys.exit(main())
