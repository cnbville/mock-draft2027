// Player tracker data: every college player since 2014 and every NFL player since 2006, from the user's own PFF
// files. tracker/history.py writes the data on their computer; the local server hands it out under local/.
// It is never part of the app or the repo, so every call here copes with "no tracker data on this computer".
//
//   loadTracker()            {meta, index, byId, links} or null when there is no data (asked for once)
//   history(rec)             every season of one player, newest first (see seasonLine)
//   leaders(group, picks)    leaderboard rows for a stat group over [{lg, season}]
//   singleGames(group, picks, days) the same with a row for every player and game
//   teamGames(lg, season, team)  one team's games, with who played on each side of the ball
//   latest(lgs, week)        every player's game of one week: his grade, what he did, and his grade over the season
//   search(index, opts, teams, then) / applyFilters(rows, conds) / totals(...)  pure, tested in tests/tracker.test.js
//   whereTest(teams, opts) / conferences(T, lgs, season)  team and conference filters, by the season he played there
//   nthTest(seasons, want)   the "Experience" filter: his first, second, third or a later season, or the first at a new team
import { norm, words } from './names.js';
import { isApp } from './platform.js';

export const LEVELS = { fbs: 'FBS', fcs: 'FCS', nfl: 'NFL' };
// PFF position -> the label the rest of the app uses
export const POS = { HB: 'RB', ED: 'EDGE', DI: 'DT', T: 'OT', G: 'OG', C: 'OC' };
export const posLabel = p => POS[p] ?? p ?? '';
export const POS_LIST = ['QB', 'HB', 'FB', 'WR', 'TE', 'T', 'IOL', 'G', 'C', 'ED', 'DI', 'LB', 'CB', 'S', 'K', 'P', 'LS'];
// Does he play the position of a filter? IOL is guards and centers together, as on the board
export const plays = (pos, want) => !want || pos === want || (want === 'IOL' && (pos === 'G' || pos === 'C'));
const MAIN_GROUP = { QB: 'pass', HB: 'rush', FB: 'block', WR: 'rec', TE: 'rec', T: 'block', G: 'block', C: 'block', K: 'kick', P: 'punt', LS: 'st',
  ED: 'def', DI: 'def', LB: 'def', CB: 'def', S: 'def' };
export const mainGroup = pos => MAIN_GROUP[pos] ?? 'st';
// What to say about one game, by stat group and, on defense, by position
const RUSHER = ['pr_grade', 'rd_grade', 'prs', 'sk', 'stop', 'tfl', 'solo', 'ast'], COVER = ['cov_grade', 'rd_grade', 'tgt', 'rec', 'yds', 'pbu', 'int', 'solo', 'stop'];
const SAY = { pass: ['grade', 'cmp', 'att', 'yds', 'td', 'int', 'btt', 'twp', 'sk'], rush: ['grade', 'att', 'yds', 'td', 'yaco', 'mtf', 'long'], rec: ['grade', 'tgt', 'rec', 'yds', 'td', 'yprr', 'drop'],
  block: ['pb_grade', 'rb_grade', 'pb_snaps', 'rb_snaps', 'prs', 'sk', 'pen'], def: ['rd_grade', 'pr_grade', 'cov_grade', 'solo', 'ast', 'stop', 'tfl', 'prs', 'mt'] };
export const sayOf = (group, pos) => (group !== 'def' ? SAY[group] : ['ED', 'DI'].includes(pos) ? RUSHER : ['CB', 'S'].includes(pos) ? COVER : SAY.def);
// Where a leaderboard starts, so one-snap players don't top it. Shown on screen and easy to change.
export const START = {
  pass: { min: ['db', 150], sort: 'grade' }, rush: { min: ['att', 60], sort: 'grade' }, rec: { min: ['tgt', 40], sort: 'yprr' },
  block: { min: ['pb_snaps', 200], sort: 'pb_grade' }, def: { min: ['snaps', 300], sort: 'grade' }, off: { min: ['snaps', 300], sort: 'grade' },
  kick: { min: ['fga', 10], sort: 'fg_pct' }, punt: { min: ['att', 20], sort: 'net' }, ret: { min: ['kr', 8], sort: 'kr_avg' },
  st: { min: ['kc', 50], sort: 'grade' },
};
// The same for single games
export const GAME_START = {
  pass: { min: ['db', 20], sort: 'grade' }, rush: { min: ['att', 8], sort: 'grade' }, rec: { min: ['tgt', 4], sort: 'grade' }, block: { min: ['pb_snaps', 20], sort: 'pb_grade' },
  def: { min: ['snaps', 25], sort: 'grade' }, off: { min: ['snaps', 25], sort: 'grade' }, kick: { min: ['fga', 1], sort: 'grade' }, punt: { min: ['att', 3], sort: 'grade' }, ret: { min: ['kr', 1], sort: 'grade' },
};
// Stats where a low number is the good one, by stat group: the first click on the column sorts them upwards.
const LOW = { off: ['pen'], pass: ['int', 'twp', 'twp_pct', 'sk', 'p2s'], rush: ['fum'], rec: ['drop', 'drop_pct'],
  block: ['prs', 'sk', 'hit', 'hur', 'pen'], def: ['mt', 'mt_pct', 'rec', 'yds', 'td', 'rtg', 'ycs'], punt: ['tb'], st: ['mt'] };
export const lowGood = (group, key) => !!LOW[group]?.includes(key);

const get = async path => {
  const r = await fetch(`local/${path}`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`Could not read ${path}`);
  return r.json();
};
const files = new Map();
const cached = path => {
  if (!files.has(path)) {
    const p = get(path);
    p.catch(() => files.delete(path));
    files.set(path, p);
    if (files.size > 120) files.delete(files.keys().next().value);
  }
  return files.get(path);
};

export { norm };

// One typing slip apart: a letter added, missing, changed or swapped with its neighbour
export function oneOff(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) i++;
  while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  const x = a.slice(i, a.length - j), y = b.slice(i, b.length - j);
  return x.length + y.length === 1 || (x.length === 1 && y.length === 1) || (x.length === 2 && y.length === 2 && x[0] === y[1] && x[1] === y[0]);
}
// Names close to a search that found nothing, the most snaps first
export function near(index, q, n = 5) {
  const toks = words(q);
  if (!toks.some(t => t.length > 3)) return [];
  const hit = p => { const w = p.n.split(' '); return toks.every(t => w.some(x => (t.length > 3 ? oneOff(t, x) : t === x))); };
  return index.filter(hit).sort((a, b) => b.snaps - a.snaps).slice(0, n);
}

// index.json rows -> records. r[12] is there only for players who changed teams: [college, NFL], each a list of
// [season, team] wherever the team is a new one, or 0 when it never was.
export const record = (r, teams) => ({
  id: r[0], name: r[1], n: norm(r[1]), pos: r[2], team: r[3], nfl: r[4], fbs: r[5], fcs: r[6], pro: r[7], snaps: r[8], grade: r[9],
  draft: r[10], elig: r[11], school: teams.ncaa[r[3]]?.name ?? '', nflName: teams.nfl[r[4]]?.name ?? '', stops: r[12] ?? null,
  schools: r[12]?.[0] ? [...new Set(r[12][0].map(s => teams.ncaa[s[1]]?.name))].filter(Boolean) : [teams.ncaa[r[3]]?.name].filter(Boolean),
  first: Math.min(...[r[5][0], r[6][0], r[7][0]].filter(Boolean)), last: Math.max(...[r[5].at(-1), r[6].at(-1), r[7].at(-1)].filter(Boolean)),
});

// The mock draft's prospects made from the user's PFF files (tracker/history.py), when this computer has them.
export async function pffClass() {
  if (isApp) return null;
  try { return await get('class.json'); } catch (e) { return null; }
}

let loading = null;
export function loadTracker() {
  loading ??= (async () => {
    if (isApp) return null; // the free Mac app (src-tauri/) has no PFF data
    try {
      const meta = await get('meta.json');
      const [rows, links] = await Promise.all([get('index.json'), get('links.json')]);
      const index = rows.map(r => record(r, meta.teams));
      const prospectOf = new Map(Object.entries(links).map(([p, id]) => [id, +p]));
      return { meta, index, byId: new Map(index.map(p => [p.id, p])), links, prospectOf };
    } catch (e) { return null; }
  })();
  return loading;
}

// What the Mac app is doing with the PFF files (its state in mac/main.swift), in plain words. '' when there is nothing to say.
export function updateWords(s) {
  const of = `: ${s.done} of ${s.total}`;
  if (s.phase === 'fetch') return s.total ? `Getting new PFF data${of}` : 'Asking PFF which games there are';
  if (s.phase === 'read') return s.total && s.done < s.total ? `Reading your PFF files${of}` : 'Rating the draft class';
  if (s.phase === 'look') return 'Looking for new PFF files';
  if (s.error) return s.error;
  if (!s.fetched) return '';
  return `${s.updated} files updated.${s.failed ? ` ${s.failed} could not be fetched, and their old files stay. Try again later.` : ''}`;
}

export const seasonsOf = p => [...p.fbs.map(season => ({ lg: 'fbs', season })), ...p.fcs.map(season => ({ lg: 'fcs', season })),
  ...p.pro.map(season => ({ lg: 'nfl', season }))].sort((a, b) => b.season - a.season || (a.lg === 'nfl' ? -1 : 1));

export async function history(p, T, picks = seasonsOf(p)) {
  const n = T.meta.buckets, shard = String(((p.id % n) + n) % n).padStart(2, '0');      // as Python counts, should an id ever be negative
  const rows = await Promise.all(picks.map(async s => ({ ...s, line: (await cached(`s/${s.lg}-${s.season}/p${shard}.json`))[p.id] })));
  return rows.filter(r => r.line);
}

// Leaderboard rows: {id, team, pos, g, season, lg, v: {key: value}}. pos: only that position
export async function leaders(T, group, picks, pos = '') {
  const keys = T.meta.groups[group].cols.map(c => c[0]);
  const parts = await Promise.all(picks.map(async s => (await cached(`s/${s.lg}-${s.season}/lb-${group}.json`)).filter(r => !pos || r[2] === pos).map(r => ({
    id: r[0], team: r[1], pos: r[2], g: r[3], season: s.season, lg: s.lg, v: Object.fromEntries(keys.map((k, i) => [k, r[i + 4]])),
  }))));
  return parts.flat();
}

// Every player and game: {id, pos, team, season, lg, w, opp, home, day, us, them, v: {key: value}}. All seasons together are up to a million rows,
// so a row points at the line that was read instead of copying it, and the files are not kept. on(day, week): only these games
export async function singleGames(T, group, picks, on = null) {
  class Stats { constructor(line) { this.line = line; } }
  T.meta.groups[group].game.forEach((k, i) => Object.defineProperty(Stats.prototype, k, { get() { return this.line[i + 2]; } }));
  class Row {
    constructor(at, line) { this.at = at; this.id = line[0]; this.pos = line[1]; this.v = new Stats(line); }
  }
  for (const k of ['lg', 'season', 'w', 'team', 'opp', 'home', 'day', 'us', 'them']) Object.defineProperty(Row.prototype, k, { get() { return this.at[k]; } });
  const read = picks.length > 3 ? get : cached, out = [];
  for (const { lg, season } of picks) {
    for (const [w, team, opp, home, day, us, them, lines] of await read(`s/${lg}-${season}/gm-${group}.json`)) {
      if (on && !on(day, w)) continue;
      const at = { lg, season, w, team, opp, home, day, us, them };
      for (const line of lines) out.push(new Row(at, line));
    }
  }
  return out;
}

// One team's games in a season, in order: [{w, opp, home, day, us, them, off, def}], with a line {id, pos, grade, snaps} for each player on each side of the ball
export async function teamGames(T, lg, season, team) {
  const games = new Map();
  for (const side of ['off', 'def']) {
    const at = ['grade', 'snaps'].map(k => T.meta.groups[side].game.indexOf(k) + 2);
    for (const [w, t, opp, home, day, us, them, lines] of await cached(`s/${lg}-${season}/gm-${side}.json`)) {
      if (t !== team) continue;
      const key = `${day ?? ''} ${w}`;
      if (!games.has(key)) games.set(key, { w, opp, home, day, us, them, off: [], def: [] });
      games.get(key)[side] = lines.map(l => ({ id: l[0], pos: l[1], grade: l[at[0]], snaps: l[at[1]] ?? 0 }));
    }
  }
  return [...games.values()].sort((a, b) => (a.day ?? '').localeCompare(b.day ?? '') || a.w - b.w);
}

// Football weeks run from Tuesday to Monday. PFF counts a whole bowl season as one week, so its own numbers say little then, and only count
// when there are no dates. games: [[week, date], ...] -> [{id, from, to, week}], the first and last day with a game in each week, the newest first
export function gameWeeks(games) {
  const weeks = new Map(), days = [...new Set(games.map(g => g[1]))].filter(Boolean).sort();
  for (const day of days) {
    const n = Math.floor((Date.parse(day) / 864e5 + 2) / 7), w = weeks.get(n);      // 1 January 1970 was a Thursday
    weeks.set(n, { id: w?.id ?? day, from: w?.from ?? day, to: day });
  }
  if (!days.length) for (const week of [...new Set(games.map(g => g[0]))].sort((a, b) => a - b)) weeks.set(week, { id: `week ${week}`, week });
  const list = [...weeks.values()].reverse(), start = days.length && new Date(Date.parse(days.at(-1)) - 6 * 864e5).toISOString().slice(0, 10), from = days.find(d => d >= start);
  return from && from !== list[0].from ? [{ id: 'last', from, to: days.at(-1) }, ...list] : list;      // on a Wednesday the newest week holds only the midweek games
}

// The games of one week in the newest season with games: {weeks, week, rows}. rows: {id, pos, team, season, lg, w, opp, home, day, us, them, grade, snaps, usual (his season's grade),
// side, group, v}. grade: PFF's for all his work in the game. group and v: the stats of his position, or of what he did instead
export async function latest(T, lgs, id = '') {
  const have = T.meta.seasons.filter(s => lgs.includes(s.lg) && s.weeks.length), year = Math.max(...have.map(s => s.season)), picks = have.filter(s => s.season === year);
  if (!picks.length) return { weeks: [], week: null, rows: [] };
  const weeks = gameWeeks((await Promise.all(picks.map(s => cached(`s/${s.lg}-${s.season}/gm-off.json`)))).flat().map(g => [g[0], g[4]])), week = weeks.find(w => w.id === id) ?? weeks[0];
  if (!week) return { weeks, week: null, rows: [] };
  const on = (day, w) => (week.week ? w === week.week : day >= week.from && day <= week.to), groups = Object.keys(T.meta.groups).filter(g => T.meta.groups[g].game.length), did = new Map(), key = r => `${r.id} ${r.lg} ${r.w} ${r.day} ${r.team}`;
  for (const [n, list] of (await Promise.all(groups.map(g => singleGames(T, g, picks, on)))).entries()) {
    for (const r of list) { const k = key(r); if (!did.has(k)) did.set(k, { row: r, by: {} }); did.get(k).by[groups[n]] = r.v; }
  }
  const all = new Map();
  for (const g of ['off', 'def', 'kick', 'punt']) for (const r of await leaders(T, g, picks)) if (r.v.grade != null) all.set(`${g} ${r.lg} ${r.id}`, r.v.grade);
  const rows = [...did.values()].map(({ row: r, by }) => {
    const side = by.def && (by.def.snaps ?? 0) > (by.off?.snaps ?? 0) ? 'def' : by.off?.snaps ? 'off' : by.def ? 'def' : by.kick ? 'kick' : by.punt ? 'punt' : null;
    const own = mainGroup(r.pos), group = by[own] ? own : side === 'def' ? 'def' : ['pass', 'rush', 'rec', 'block', 'kick', 'punt', 'ret'].find(g => by[g]) ?? side;
    return { id: r.id, pos: r.pos, team: r.team, season: r.season, lg: r.lg, w: r.w, opp: r.opp, home: r.home, day: r.day, us: r.us, them: r.them,
      grade: side && by[side].grade, snaps: by[side]?.snaps ?? null, usual: all.get(`${side} ${r.lg} ${r.id}`) ?? null, side, group, v: by[group] ?? {} };
  });
  return { weeks, week, rows };
}

// ---------- teams and conferences ----------
// Players transfer and schools change conference, so both are looked up for one season.
export const LGS = { '': ['fbs', 'fcs', 'nfl'], college: ['fbs', 'fcs'], fbs: ['fbs'], fcs: ['fcs'], nfl: ['nfl'] };
const league = lg => (lg === 'nfl' ? 'nfl' : 'ncaa');

// The team ids he played for in a season (more than one after a trade)
export function teamsIn(p, lg, season) {
  const own = p.stops?.[lg === 'nfl' ? 1 : 0];
  if (!own) return [lg === 'nfl' ? p.nfl : p.team];
  const now = own.filter(s => s[0] === season);
  return (now.length ? now : [own.findLast(s => s[0] < season) ?? own[0]]).map(s => s[1]);
}

// meta.json: team.confs = [[first season, PFF's name, tier]]; tier 2 is a power conference that season, 1 other FBS, 0 the rest
export const confOf = (team, season) => team?.confs?.findLast(c => c[0] <= season) ?? team?.confs?.[0] ?? null;
const CONF = { 'The American': 'American', 'C-USA': 'Conference USA', MWC: 'Mountain West', 'IND (FBS)': 'Independent', 'IND (FCS)': 'Independent', Ivy: 'Ivy League',
  'Big South - OVC Football Association': 'Big South-OVC', 'Western Athletic Conference': 'WAC', power: 'Power conferences', other: 'Other FBS conferences' };
export const confLabel = name => CONF[name] ?? name ?? '';

// Filters by team name and conference -> (level, team id, season) => true or false; null when neither is set.
// A full name means that team alone: "Texas" is not Texas Tech.
export function whereTest(teams, { school = '', conf = '' } = {}) {
  const text = norm(school);
  if (!text && !conf) return null;
  const named = l => {
    const all = Object.entries(teams[l]).map(([f, t]) => [+f, norm(t.name)]), same = all.filter(([, n]) => n === text);
    return new Set((same.length ? same : all.filter(([, n]) => n.includes(text))).map(([f]) => f));
  };
  const ids = text ? { ncaa: named('ncaa'), nfl: named('nfl') } : null;
  const inConf = (c, lg) => !!c && (conf === 'power' ? c[2] === 2 : conf === 'other' ? c[2] === 1 : c[1] === conf || (lg === 'nfl' && c[1].startsWith(`${conf} `)));
  return (lg, f, season) => (!ids || ids[league(lg)].has(f)) && (!conf || inConf(confOf(teams[league(lg)][f], season), lg));
}

// "Experience": which season of his it was, by the seasons with a snap in the files, college and NFL apart. seasons: meta.seasons; want: '1', '2', '3' or
// '4' for the fourth and later ones -> (p, lg, season) => true or false; null when it is not set. Without a season it is his latest one at that level.
// Who was there already when the files begin has earlier seasons nobody can count, so for him only a fourth or later one is sure.
export const NTH = [['', 'All'], ['1', '1st season'], ['2', '2nd season'], ['3', '3rd season'], ['4', '4th or later'], ['moved', 'Came from another team']];
export function nthTest(seasons, want) {
  if (!want) return null;
  if (want === 'moved') return (p, lg, season = 0) => {       // the season before he ended somewhere else. Not from college into the NFL
    const all = lg === 'nfl' ? p.pro : [...new Set([...p.fbs, ...p.fcs])].sort((a, b) => a - b), n = season ? all.indexOf(+season) : all.length - 1, team = y => teamsIn(p, lg, y).at(-1);
    return n > 0 && team(all[n]) !== team(all[n - 1]);
  };
  const from = lg => Math.min(...seasons.filter(s => s.lg === lg).map(s => s.season)), start = { fbs: from('fbs'), fcs: from('fcs'), nfl: from('nfl') };
  return (p, lg, season = 0) => {
    const all = lg === 'nfl' ? p.pro : [...new Set([...p.fbs, ...p.fcs])].sort((a, b) => a - b), n = season ? all.indexOf(+season) + 1 : all.length;
    const sure = all[0] > start[lg === 'nfl' ? 'nfl' : p.fbs[0] === all[0] ? 'fbs' : 'fcs'];
    return n > 0 && (+want === 4 ? n > 3 : sure && n === +want);
  };
}

// What a conference filter can offer for these levels and a season ('' = any): {fbs: [names], fcs, nfl}, power conferences first
export function conferences(T, lgs, season = '') {
  const out = {};
  for (const lg of lgs) {
    const years = T.meta.seasons.filter(s => s.lg === lg && (!season || s.season === +season)).map(s => s.season), got = new Map();
    for (const t of Object.values(T.meta.teams[league(lg)])) {
      for (const y of years) {
        const c = confOf(t, y);
        if (c?.[1] && (lg === 'nfl' || (lg === 'fbs') === c[2] > 0)) got.set(c[1], Math.max(got.get(c[1]) ?? 0, c[2]));
      }
    }
    const names = [...got].sort((a, b) => b[1] - a[1] || confLabel(a[0]).localeCompare(confLabel(b[0]))).map(x => x[0]);
    if (names.length) out[lg] = lg === 'fbs' ? ['power', 'other', ...names] : lg === 'nfl' ? ['AFC', 'NFC', ...names] : names;
  }
  return out;
}

// ---------- pure logic ----------
// Every word must start a word of the name, or (after at least one name word) of a school, NFL team or position.
// Level, season, team and conference must all fit the same season of his. teams: meta.teams, for the last two.
// then(a, b): the order of players who match equally well, most snaps first when left out.
export function search(index, { q = '', pos = '', level = '', season = '', school = '', conf = '' } = {}, teams = null, then = (a, b) => b.snaps - a.snaps) {
  const toks = words(q), out = [];
  const year = +season || 0, whole = toks.join(' '), lgs = LGS[level], there = whereTest(teams, { school, conf });
  const played = p => lgs.some(lg => p[lg === 'nfl' ? 'pro' : lg].some(y => (!year || y === year) && (!there || teamsIn(p, lg, y).some(f => there(lg, f, y)))));
  for (const p of index) {
    if (!plays(p.pos, pos)) continue;
    if ((level || year || there) && !played(p)) continue;
    let sc = 0;
    if (toks.length) {
      const words = p.n.split(' ');
      const inName = toks.filter(t => words.some(w => w.startsWith(t))).length;
      if (p.n === whole) sc = 0;
      else if (toks.length > 1 && p.n.startsWith(whole)) sc = 1;      // one word alone is a last name as often as a first name
      else if (inName === toks.length) sc = 2;
      else if (inName) {
        const rest = `${norm(p.schools.join(' '))} ${norm(p.nflName)} ${norm(posLabel(p.pos))}`.split(' ');
        if (!toks.every(t => words.some(w => w.startsWith(t)) || rest.some(w => w.startsWith(t)))) continue;
        sc = 3;
      } else continue;
    }
    out.push([sc, p]);
  }
  return out.sort((a, b) => a[0] - b[0] || then(a[1], b[1])).map(x => x[1]);
}

// One stat of a leaderboard row, as it is or per game
export const statOf = (r, key, per = false) => (per && r.v[key] != null ? (r.g ? r.v[key] / r.g : null) : r.v[key]);

// conds: [{key, op: 'min'|'max', value, per}] - a blank value is ignored; a player without the stat never passes. per: the value is per game
export function applyFilters(rows, conds, pos = '') {
  const cs = conds.filter(c => c.value !== '' && c.value != null && !Number.isNaN(+c.value));
  return rows.filter(r => plays(r.pos, pos) && cs.every(c => { const v = statOf(r, c.key, c.per); return v != null && (c.op === 'max' ? v <= +c.value : v >= +c.value); }));
}

export function sortRows(rows, key, dir = -1, per = false) {
  return rows.slice().sort((a, b) => {
    const x = statOf(a, key, per), y = statOf(b, key, per);
    if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1;
    return (x - y) * dir;
  });
}

// Career rates that follow from the added-up counting stats, with the formulas PFF uses (checked: docs/tracker.md)
const cap = x => Math.max(0, Math.min(2.375, x));
const rating = (att, cmp, yds, td, int) => 100 / 6 * (cap((cmp / att - 0.3) * 5) + cap((yds / att - 3) / 4) + cap(td / att * 20) + cap(2.375 - int / att * 25));
const RATES = {
  pass: { cmp_pct: t => 100 * t.cmp / t.att, ypa: t => t.yds / t.att, rtg: t => rating(t.att, t.cmp, t.yds, t.td, t.int) },
  rush: { ypa: t => t.yds / t.att, yaco_att: t => t.yaco / t.att },
  rec: { yprr: t => t.yds / t.routes, ypr: t => t.yds / t.rec, catch_pct: t => 100 * t.rec / t.tgt, drop_pct: t => 100 * t.drop / (t.drop + t.rec) },
  def: { mt_pct: t => 100 * t.mt / (t.solo + t.ast + t.mt), rtg: t => rating(t.tgt, t.rec, t.yds, t.td, t.int) },
  kick: { fg_pct: t => 100 * t.fgm / t.fga },
  ret: { kr_avg: t => t.kr_yds / t.kr, pr_avg: t => t.pr_yds / t.pr },
};
// Counting stats added up, the rates above worked out from them, and the longest play. Grades and PFF's own ratings
// have no honest total, so they stay empty.
export function totals(lines, cols, group = '') {
  const at = Object.fromEntries(cols.map((c, i) => [c[0], i]));
  const sum = cols.map(([key, , , dec], i) => {
    const have = lines.map(l => l[i]).filter(v => v != null);
    if (!have.length || dec !== 0 || key.endsWith('_pct')) return null;
    return key === 'long' ? Math.max(...have) : have.reduce((a, b) => a + b, 0);
  });
  const t = new Proxy({}, { get: (_, k) => sum[at[k]] ?? NaN });
  return cols.map(([key], i) => {
    const v = RATES[group]?.[key]?.(t);
    return v == null ? sum[i] : Number.isFinite(v) ? v : null;
  });
}

const NFL_WEEKS = { 28: 'Wild card', 29: 'Divisional', 30: 'Conf. final', 32: 'Super Bowl' };
export const weekLabel = (lg, w) => (lg === 'nfl' && NFL_WEEKS[w]) || `Week ${w}`;
export const result = (us, them) => (us == null || them == null ? '' : `${us > them ? 'W' : us < them ? 'L' : 'T'} ${us}-${them}`);
