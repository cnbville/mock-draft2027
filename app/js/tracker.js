// Player tracker data: every college player since 2014 and every NFL player since 2006, from the user's own PFF
// files. tracker/history.py writes the data on their computer; the local server hands it out under local/.
// It is never part of the app or the repo, so every call here copes with "no tracker data on this computer".
//
//   loadTracker()            {meta, index, byId, links} or null when there is no data (asked for once)
//   history(rec)             every season of one player, newest first (see seasonLine)
//   leaders(group, picks)    leaderboard rows for a stat group over [{lg, season}]
//   search(index, opts) / applyFilters(rows, conds) / totals(...)  pure, tested in tests/tracker.test.js
import { isApp } from './platform.js';

export const LEVELS = { fbs: 'FBS', fcs: 'FCS', nfl: 'NFL' };
// PFF position -> the label the rest of the app uses
export const POS = { HB: 'RB', ED: 'EDGE', DI: 'DT', T: 'OT', G: 'OG', C: 'OC' };
export const posLabel = p => POS[p] ?? p ?? '';
export const POS_LIST = ['QB', 'HB', 'FB', 'WR', 'TE', 'T', 'G', 'C', 'ED', 'DI', 'LB', 'CB', 'S', 'K', 'P', 'LS'];
const MAIN_GROUP = { QB: 'pass', HB: 'rush', FB: 'block', WR: 'rec', TE: 'rec', T: 'block', G: 'block', C: 'block', K: 'kick', P: 'punt', LS: 'st',
  ED: 'def', DI: 'def', LB: 'def', CB: 'def', S: 'def' };
export const mainGroup = pos => MAIN_GROUP[pos] ?? 'st';
// Where a leaderboard starts, so one-snap players don't top it. Shown on screen and easy to change.
export const START = {
  pass: { min: ['db', 150], sort: 'grade' }, rush: { min: ['att', 60], sort: 'grade' }, rec: { min: ['tgt', 40], sort: 'yprr' },
  block: { min: ['pb_snaps', 200], sort: 'pb_grade' }, def: { min: ['snaps', 300], sort: 'grade' }, off: { min: ['snaps', 300], sort: 'grade' },
  kick: { min: ['fga', 10], sort: 'fg_pct' }, punt: { min: ['att', 20], sort: 'net' }, ret: { min: ['kr', 8], sort: 'kr_avg' },
  st: { min: ['kc', 50], sort: 'grade' },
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

export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[.'’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const initials = s => s.replace(/\b([a-z]) (?=[a-z]\b)/g, '$1'); // "c j stroud" -> "cj stroud"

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
  const toks = initials(norm(q)).split(' ').filter(Boolean);
  if (!toks.some(t => t.length > 3)) return [];
  const hit = p => { const w = p.n.split(' '); return toks.every(t => w.some(x => (t.length > 3 ? oneOff(t, x) : t === x))); };
  return index.filter(hit).sort((a, b) => b.snaps - a.snaps).slice(0, n);
}

// index.json rows -> records
export const record = (r, teams) => ({
  id: r[0], name: r[1], n: norm(r[1]), pos: r[2], team: r[3], nfl: r[4], fbs: r[5], fcs: r[6], pro: r[7], snaps: r[8], grade: r[9],
  draft: r[10], elig: r[11], school: teams.ncaa[r[3]]?.name ?? '', nflName: teams.nfl[r[4]]?.name ?? '',
  first: Math.min(...[r[5][0], r[6][0], r[7][0]].filter(Boolean)), last: Math.max(...[r[5].at(-1), r[6].at(-1), r[7].at(-1)].filter(Boolean)),
});

// The mock draft's players with PFF's college stats instead of the free play-by-play, when this computer has them.
export async function pffSeasons() {
  if (isApp) return null;
  try { return await get('prospects.json'); } catch (e) { return null; }
}

let loading = null;
export function loadTracker() {
  loading ??= (async () => {
    if (isApp) return null; // the Mac app can't read the folder yet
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

export const seasonsOf = p => [...p.fbs.map(season => ({ lg: 'fbs', season })), ...p.fcs.map(season => ({ lg: 'fcs', season })),
  ...p.pro.map(season => ({ lg: 'nfl', season }))].sort((a, b) => b.season - a.season || (a.lg === 'nfl' ? -1 : 1));

export async function history(p, T, picks = seasonsOf(p)) {
  const shard = String(p.id % T.meta.buckets).padStart(2, '0');
  const rows = await Promise.all(picks.map(async s => ({ ...s, line: (await cached(`s/${s.lg}-${s.season}/p${shard}.json`))[p.id] })));
  return rows.filter(r => r.line);
}

// Leaderboard rows: {id, team, pos, g, season, lg, v: {key: value}}
export async function leaders(T, group, picks) {
  const keys = T.meta.groups[group].cols.map(c => c[0]);
  const parts = await Promise.all(picks.map(async s => (await cached(`s/${s.lg}-${s.season}/lb-${group}.json`)).map(r => ({
    id: r[0], team: r[1], pos: r[2], g: r[3], season: s.season, lg: s.lg, v: Object.fromEntries(keys.map((k, i) => [k, r[i + 4]])),
  }))));
  return parts.flat();
}

// ---------- pure logic ----------
// Every word must start a word of the name, or (after at least one name word) of the school, NFL team or position.
export function search(index, { q = '', pos = '', level = '', season = '', school = '' } = {}) {
  const toks = initials(norm(q)).split(' ').filter(Boolean), sch = norm(school), out = [];
  const year = +season || 0, whole = toks.join(' ');
  for (const p of index) {
    if (pos && p.pos !== pos) continue;
    const years = level === 'college' ? null : level === 'fbs' ? p.fbs : level === 'fcs' ? p.fcs : level === 'nfl' ? p.pro : null;
    if (years && !(year ? years.includes(year) : years.length)) continue;
    if (level === 'college' && !(year ? p.fbs.includes(year) || p.fcs.includes(year) : p.fbs.length || p.fcs.length)) continue;
    if (!level && year && !(p.fbs.includes(year) || p.fcs.includes(year) || p.pro.includes(year))) continue;
    if (sch && !norm(p.school).includes(sch) && !norm(p.nflName).includes(sch)) continue;
    let sc = 0;
    if (toks.length) {
      const words = p.n.split(' ');
      const inName = toks.filter(t => words.some(w => w.startsWith(t))).length;
      if (p.n === whole) sc = 0;
      else if (p.n.startsWith(whole)) sc = 1;
      else if (inName === toks.length) sc = 2;
      else if (inName) {
        const rest = `${norm(p.school)} ${norm(p.nflName)} ${norm(posLabel(p.pos))}`.split(' ');
        if (!toks.every(t => words.some(w => w.startsWith(t)) || rest.some(w => w.startsWith(t)))) continue;
        sc = 3;
      } else continue;
    }
    out.push([sc, p]);
  }
  return out.sort((a, b) => a[0] - b[0] || b[1].snaps - a[1].snaps).map(x => x[1]);
}

// conds: [{key, op: 'min'|'max', value}] - a blank value is ignored; a player without the stat never passes
export function applyFilters(rows, conds, pos = '') {
  const cs = conds.filter(c => c.value !== '' && c.value != null && !Number.isNaN(+c.value));
  return rows.filter(r => (!pos || r.pos === pos) && cs.every(c => r.v[c.key] != null && (c.op === 'max' ? r.v[c.key] <= +c.value : r.v[c.key] >= +c.value)));
}

export function sortRows(rows, key, dir = -1) {
  return rows.slice().sort((a, b) => {
    const x = a.v[key], y = b.v[key];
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
