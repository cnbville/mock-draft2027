// One team's season from the PFF files: who played there, how good each unit was, and the games. The screen is views/roster.js.
//
//   place(arg) / address({lg, season, team})   'fbs2026.194', the address of the screen
//   squads(T)                      {'fbs2026.194': how many players the files have}, counted once
//   levelOf(T, lg, season, team)   the level under which a school's season is in the files, null when it is not: for links to a team
//   newestOf(T, league, name)      {lg, season, team} of a school or NFL team by its full name, null when there is none
//   teamYears(T, league, team)     [{lg, season}] with players of that team, newest first. league: 'ncaa' or 'nfl'
//   teamSeason(T, {lg, season, team})   loads it: {players, units, games, record, conf}
//     players  [{id, pos, g, team, also (his team at the end of the season, when it is another one), by: {group: {key: value}}, side, grade, snaps}]
//     games    [{w, opp, home, day, us, them, post, best: {off: line, def: line}}] in order. line: {id, pos, grade, snaps}
//     record   {won, lost, tied, post: [won, lost]}: playoff games of the NFL apart
//     units    [{key, value, n, of}]: the average grade, each player counted by his plays, and its place among the teams of that level
//   before(p, lg, season, team) / after(T, p, lg, season, team, pick)   where he came from and went: [kind, ...facts], worded by the screen
// Pure but for teamSeason(). Tests: tests/team-season.test.js
import { leaders, teamGames, teamsIn, confOf, norm } from './tracker.js';

export const place = arg => { const m = /^(fbs|fcs|nfl)(\d{4})\.(\d+)$/.exec(arg ?? ''); return m && { lg: m[1], season: +m[2], team: +m[3] }; };
export const address = ({ lg, season, team }) => `${lg}${season}.${team}`;
const league = lg => (lg === 'nfl' ? 'nfl' : 'ncaa');
const counted = new WeakMap();
export function squads(T) {
  if (counted.has(T)) return counted.get(T);
  const n = {};
  for (const p of T.index) for (const lg of ['fbs', 'fcs', 'nfl']) for (const season of p[lg === 'nfl' ? 'pro' : lg]) for (const team of teamsIn(p, lg, season)) { const k = `${lg}${season}.${team}`; n[k] = (n[k] ?? 0) + 1; }
  counted.set(T, n);
  return n;
}
// An FBS team can meet one from the FCS, and one from Division II, which the files don't have
export function levelOf(T, lg, season, team) {
  const n = l => squads(T)[`${l}${season}.${team}`] ?? 0;
  if (lg === 'nfl') return n('nfl') ? 'nfl' : null;
  return n('fbs') || n('fcs') ? (n('fbs') >= n('fcs') ? 'fbs' : 'fcs') : null;
}
export function newestOf(T, kind, name) {
  const key = norm(name), team = +(Object.entries(T.meta.teams[kind]).find(([, t]) => !t.star && (norm(t.name) === key || (kind === 'nfl' && norm(t.nick) === key)))?.[0] ?? 0), year = team && teamYears(T, kind, team)[0];
  return year ? { ...year, team } : null;
}

// [key, stat group, grade, what a player counts by]
const by = (...keys) => v => keys.reduce((a, k) => a + (v[k] ?? 0), 0);
export const UNITS = [
  ['pass', 'pass', 'grade', by('db')], ['rush', 'rush', 'grade', by('att')], ['rec', 'rec', 'grade', by('routes')], ['pb', 'block', 'pb_grade', by('pb_snaps')], ['rb', 'block', 'rb_grade', by('rb_snaps')],
  ['rd', 'def', 'rd_grade', by('snaps')], ['pr', 'def', 'pr_grade', by('pr_snaps')], ['cov', 'def', 'cov_grade', by('cov_snaps')], ['tk', 'def', 'tk_grade', by('snaps')], ['st', 'st', 'grade', by('kc', 'pc', 'kr', 'pr')],
];
// The parts of a depth chart: [name, positions, side]
export const PARTS = [['Quarterbacks', ['QB'], 'off'], ['Running backs', ['HB', 'FB'], 'off'], ['Wide receivers', ['WR'], 'off'], ['Tight ends', ['TE'], 'off'], ['Offensive line', ['T', 'G', 'C'], 'off'],
  ['Edge rushers', ['ED'], 'def'], ['Defensive tackles', ['DI'], 'def'], ['Linebackers', ['LB'], 'def'], ['Cornerbacks', ['CB'], 'def'], ['Safeties', ['S'], 'def'], ['Kickers, punters and long snappers', ['K', 'P', 'LS'], 'st']];

// A handful of players is an all-star game or a slip in the files, not a season
export function teamYears(T, kind, team) {
  const n = squads(T), seasons = T.meta.seasons.filter(s => (s.lg === 'nfl') === (kind === 'nfl') && n[`${s.lg}${s.season}.${team}`] > 10);
  return seasons.map(({ lg, season }) => ({ lg, season })).sort((a, b) => b.season - a.season);
}

// How good each unit was, against every team of that level. rows: {group: leaders()}, level(team): does it belong to this level
export function units(rows, team, level) {
  return UNITS.map(([key, group, grade, plays]) => {
    const sum = new Map();
    for (const r of rows[group] ?? []) {
      const n = plays(r.v);
      if (r.v[grade] == null || !(n > 0) || !level(r.team)) continue;
      const s = sum.get(r.team) ?? [0, 0];
      sum.set(r.team, [s[0] + r.v[grade] * n, s[1] + n]);
    }
    const most = Math.max(0, ...[...sum.values()].map(s => s[1])), all = [...sum].filter(([, s]) => s[1] >= most / 5).map(([t, s]) => [t, s[0] / s[1]]), mine = all.find(([t]) => t === team);
    return mine ? { key, value: mine[1], n: 1 + all.filter(([, v]) => v > mine[1]).length, of: all.length } : null;
  }).filter(Boolean);
}

export function record(games) {
  const done = games.filter(g => g.us != null && g.them != null), count = (list, f) => list.filter(f).length, won = g => g.us > g.them, lost = g => g.us < g.them, main = done.filter(g => !g.post), post = done.filter(g => g.post);
  return { won: count(main, won), lost: count(main, lost), tied: count(main, g => g.us === g.them), post: post.length ? [count(post, won), count(post, lost)] : null };
}

const GROUPS = ['off', 'def', 'pass', 'rush', 'rec', 'block', 'kick', 'punt', 'ret', 'st'];
export async function teamSeason(T, { lg, season, team }) {
  const at = [{ lg, season }], groups = GROUPS.filter(g => T.meta.groups[g]), [games, ...lists] = await Promise.all([teamGames(T, lg, season, team), ...groups.map(g => leaders(T, g, at))]);
  const rows = Object.fromEntries(groups.map((g, i) => [g, lists[i]])), teams = T.meta.teams[league(lg)], tier = t => confOf(teams[t], season)?.[2] ?? 0;
  // Everybody whose season counts for this team, and those who played for it and left before the end
  const was = new Set(games.flatMap(g => [...g.off, ...g.def].map(l => l.id))), players = new Map(), here = id => was.has(id) || (T.byId.has(id) && teamsIn(T.byId.get(id), lg, season).includes(team));
  for (const g of groups) for (const r of rows[g]) {
    if (r.team !== team && !here(r.id)) continue;
    const p = players.get(r.id) ?? { id: r.id, pos: r.pos, g: r.g, team: r.team, also: r.team === team ? null : r.team, by: {} };
    p.by[g] = r.v;
    players.set(r.id, p);
  }
  for (const p of players.values()) {
    const off = p.by.off?.snaps ?? 0, def = p.by.def?.snaps ?? 0, own = { K: 'kick', P: 'punt', LS: 'st' }[p.pos];
    p.side = own && p.by[own] ? own : def > off ? 'def' : off ? 'off' : p.by.def ? 'def' : p.by.st ? 'st' : Object.keys(p.by)[0];
    p.grade = p.by[p.side]?.grade ?? null;
    p.snaps = Math.max(off, def);
  }
  const top = list => list.filter(l => l.grade != null && l.snaps >= 20).sort((a, b) => b.grade - a.grade || b.snaps - a.snaps)[0] ?? null;
  const list = games.map(({ off, def, ...g }) => ({ ...g, post: lg === 'nfl' && g.w > 27, best: { off: top(off), def: top(def) } }));
  return { players: [...players.values()], games: list, record: record(list), conf: confOf(teams[team], season),
    units: units(rows, team, t => !teams[t]?.star && (lg === 'nfl' || (lg === 'fbs') === tier(t) > 0)) };
}

// ---------- his way in and out ----------
const college = p => [...new Set([...p.fbs, ...p.fcs])].sort((a, b) => a - b);
const teamThen = (p, lg, season) => teamsIn(p, lg, season).at(-1);
const lastYear = (T, nfl) => Math.max(...T.meta.seasons.filter(s => (s.lg === 'nfl') === nfl).map(s => s.season));

// ['team', lg, id] another team the year before, ['back', year] he had not played since, ['first'] nothing before
export function before(p, lg, season, team) {
  const nfl = lg === 'nfl', all = nfl ? p.pro : college(p), last = all.filter(y => y < season).at(-1);
  if (!last) return nfl && college(p).length ? ['team', p.fbs.at(-1) > (p.fcs.at(-1) ?? 0) ? 'fbs' : 'fcs', p.team] : ['first'];
  const then = teamThen(p, nfl ? 'nfl' : p.fbs.includes(last) ? 'fbs' : 'fcs', last);
  return then !== team ? ['team', nfl ? 'nfl' : p.fbs.includes(last) ? 'fbs' : 'fcs', then, last] : last < season - 1 ? ['back', last] : ['same'];
}
// ['draft', pick] or ['undrafted', team id] he went to the NFL, ['team', lg, id] another team, ['same'], ['out'] no season since, ['later', year] he came back later,
// ['open'] nobody knows yet: the season after is not in the files
export function after(T, p, lg, season, team, pick = null) {
  const nfl = lg === 'nfl', all = nfl ? p.pro : college(p), next = all.find(y => y > season);
  if (next) {
    const now = nfl ? 'nfl' : p.fbs.includes(next) ? 'fbs' : 'fcs', then = teamThen(p, now, next);
    return next > season + 1 ? ['later', next, now, then] : then !== team ? ['team', now, then] : ['same'];
  }
  if (!nfl && pick && pick !== 'none' && pick.year > season) return ['draft', pick];
  if (!nfl && p.pro.length && p.pro[0] > season) return ['undrafted', teamThen(p, 'nfl', p.pro[0])];
  return season >= lastYear(T, nfl) ? ['open'] : ['out'];
}
