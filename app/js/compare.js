// Side by side: the logic behind #compare (up to four players from the tracker). The screen is views/compare.js, the
// buttons and the bar that collect players are ui/compare-bar.js. Pure except for picks(), which keeps the list for this tab.
//
// A pick is {id, s}: a PFF id and which of his numbers to use. s is '' (latest season), 'lc' (last college season),
// 'college' or 'nfl' (career), or one season such as 'fbs2025'. The address holds them: #compare/1234.fbs2025,5678
import { START, lowGood, totals } from './tracker.js';

export const MAX = 4;
export const WHEN = [['', 'Latest season'], ['lc', 'Last college season'], ['college', 'College career'], ['nfl', 'NFL career']];

// Stats that show a role, a style or a workload. More is not better, so they get no best mark and no percentile.
const ROLE = { off: ['snaps', 'pass_snaps', 'run_snaps'], pass: ['db', 'att', 'adot', 'ttt', 'deep_att'], rush: ['att', 'zone', 'gap'],
  rec: ['routes', 'tgt', 'adot', 'ct_tgt', 'slot_pct', 'wide_pct', 'inline_pct', 'deep_tgt'],
  block: ['pb_snaps', 'rb_snaps', 'lt', 'lg', 'ce', 'rg', 'rt', 'te'], def: ['snaps', 'tgt', 'pr_snaps', 'cov_snaps', 'dl', 'box', 'slot', 'wide', 'deep'],
  kick: ['fga', 'a40', 'a50', 'xpa', 'ko'], punt: ['att'], ret: ['kr', 'pr'], st: ['kc', 'pc', 'kr', 'pr'] };
export const isRole = (group, key) => !!ROLE[group]?.includes(key);
export const isCount = c => c[3] === 0 && !c[0].endsWith('_pct') && c[0] !== 'long';
// Few drops or sacks allowed can just mean few plays, so a count where low is good gets no mark either. The rates next to it do.
export const unmarked = (group, c) => isRole(group, c[0]) || (isCount(c) && lowGood(group, c[0]));

export const parse = arg => String(arg ?? '').split(',').map(x => x.match(/^(\d+)(?:\.(lc|college|nfl|(?:fbs|fcs|nfl)\d{4}))?$/)).filter(Boolean)
  .map(m => ({ id: +m[1], s: m[2] ?? '' })).filter((p, i, a) => a.findIndex(q => q.id === p.id && q.s === p.s) === i).slice(0, MAX);
export const format = picks => picks.map(p => (p.s ? `${p.id}.${p.s}` : p.id)).join(',');

// The numbers a pick stands for. seasons: tracker.js history(), newest first.
// -> {label, lg, season, pos, team, g, v: [one value per column] or null when he has none of these stats} or null
export function pickLine(seasons, s, group, cols) {
  const real = seasons.filter(x => !x.line.only), list = real.length ? real : seasons;
  const one = x => x && { lg: x.lg, season: x.season, pos: x.line.pos, team: x.line.t.at(-1), g: x.line.g, v: x.line.s[group] ?? null };
  if (s === 'college' || s === 'nfl') {
    const part = list.filter(x => (x.lg === 'nfl') === (s === 'nfl'));
    if (!part.length) return null;
    const have = part.filter(x => x.line.s[group]);
    return { ...one(part[0]), season: null, years: part.length, g: have.reduce((a, x) => a + x.line.g, 0), v: have.length ? totals(have.map(x => x.line.s[group]), cols, group) : null };
  }
  if (s === '') return one(list[0]) ?? null;
  if (s === 'lc') return one(list.find(x => x.lg !== 'nfl')) ?? null;
  return one(list.find(x => `${x.lg}${x.season}` === s)) ?? null;
}

export const perGame = (v, g, cols) => v?.map((x, i) => (x != null && g && isCount(cols[i]) ? x / g : x)) ?? null;

// How much of a stat group counts as a real sample: where Stat search starts, or a fifth of the busiest player early in a season.
export function sample(rows, group) {
  const [key, most] = START[group].min, top = rows.reduce((a, r) => Math.max(a, r.v[key] ?? 0), 0);
  return { key, min: Math.max(1, Math.min(most, Math.ceil(top / 5))) };
}

// Percentiles against everyone at his position that season with a real sample. 99 = better than nearly all of them;
// where a low number is the good one it is turned round. rows: tracker.js leaders() for his level and season.
export function standing(rows, { id, pos, g, v }, group, cols, per = false) {
  const { key, min } = sample(rows, group), pool = rows.filter(r => r.pos === pos && r.v[key] >= min);
  if (pool.length < 20 || !v) return null;
  const others = pool.filter(r => r.id !== id), pct = {};
  cols.forEach((c, i) => {
    if (v[i] == null || unmarked(group, c)) return;
    const game = per && isCount(c), mine = game ? v[i] / g : v[i];
    const vals = others.map(r => (game && r.v[c[0]] != null ? r.v[c[0]] / r.g : r.v[c[0]])).filter(x => x != null);
    if (vals.length < 19) return;
    const low = lowGood(group, c[0]);
    const beat = vals.reduce((a, x) => a + (x === mine ? 0.5 : (low ? x > mine : x < mine) ? 1 : 0), 0);
    pct[c[0]] = Math.max(1, Math.min(99, Math.round(beat / vals.length * 100)));
  });
  return { n: pool.length, key, min, pct };
}

// The same percentiles for a whole table, for the colors in Search by stats. rows: all of leaders() for the levels and seasons in it.
// -> r => null when too few at his position played enough, or {n, min, key, few, of(col)}. few: he has too few plays himself. of(col): 1 to 99 or null
export function ranker(rows, group, cols, per = false) {
  const year = r => `${r.lg}${r.season}`, years = new Map(), pools = new Map();
  for (const r of rows) { const k = year(r); if (years.has(k)) years.get(k).push(r); else years.set(k, [r]); }
  const samples = new Map([...years].map(([k, list]) => [k, sample(list, group)]));
  const value = (r, c) => (r.v[c[0]] == null ? null : per && isCount(c) ? r.v[c[0]] / r.g : r.v[c[0]]);
  const poolOf = r => {
    const name = `${year(r)}.${r.pos}`;
    if (!pools.has(name)) {
      const { key, min } = samples.get(year(r)), list = years.get(year(r)).filter(x => x.pos === r.pos && x.v[key] >= min);
      pools.set(name, list.length < 20 ? null : { key, min, list, ids: new Set(list.map(x => x.id)), sorted: new Map() });
    }
    return pools.get(name);
  };
  // How many of a sorted list are smaller than x, or with equal ones too
  const under = (a, x, equal) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x || (equal && a[m] === x)) lo = m + 1; else hi = m; } return lo; };
  return r => {
    const P = poolOf(r);
    if (!P) return null;
    const of = c => {
      const mine = value(r, c);
      if (mine == null || unmarked(group, c)) return null;
      if (!P.sorted.has(c[0])) P.sorted.set(c[0], P.list.map(x => value(x, c)).filter(x => x != null).sort((a, b) => a - b));
      const all = P.sorted.get(c[0]), self = P.ids.has(r.id) ? 1 : 0, n = all.length - self, less = under(all, mine), same = under(all, mine, true) - less - self;
      if (n < 19) return null;
      return Math.max(1, Math.min(99, Math.round(((lowGood(group, c[0]) ? n - less - same : less) + same / 2) / n * 100)));
    };
    return { n: P.list.length, key: P.key, min: P.min, few: !(r.v[P.key] >= P.min), of };
  };
}

// Where one season stands among all seasons at his position in the files: { n, from, to, list: [{ c, rank, n, tied }] }, his best places first.
// rows: the stat group's leaders of all those seasons, me one of them. Everybody needs enough plays for his own year.
export function ever(rows, me, group, cols) {
  const years = new Map();
  for (const r of rows) if (r.pos === me.pos) years.set(r.season, [...(years.get(r.season) ?? []), r]);
  const pool = [...years.values()].flatMap(list => { const { key, min } = sample(list, group); return list.filter(r => r.v[key] >= min); });
  if (!pool.includes(me) || pool.length < 100 || years.size < 3) return null;
  const list = cols.filter(c => me.v[c[0]] != null && !unmarked(group, c)).map(c => {
    const all = pool.map(r => r.v[c[0]]).filter(x => x != null), mine = me.v[c[0]], low = lowGood(group, c[0]);
    return { c, n: all.length, rank: 1 + all.filter(x => (low ? x < mine : x > mine)).length, tied: all.filter(x => x === mine).length - 1 };
  }).filter(x => x.n >= 100 && x.tied < x.n / 50).sort((a, b) => a.rank / a.n - b.rank / b.n);
  return { n: pool.length, from: Math.min(...years.keys()), to: Math.max(...years.keys()), list };
}

// Which players have the best value of a stat (their places in the list). Nobody when it only shows a role or playing time,
// when fewer than two have it, or when all are level. A rate or grade from a small sample can't be the best.
export function best(values, group, col, enough = []) {
  if (unmarked(group, col)) return [];
  const ok = values.map((v, i) => ({ v, i })).filter(x => x.v != null);
  if (ok.length < 2 || ok.every(x => x.v === ok[0].v)) return [];
  const able = isCount(col) ? ok : ok.filter(x => enough[x.i] !== false);
  if (!able.length) return [];
  const top = lowGood(group, col[0]) ? Math.min(...able.map(x => x.v)) : Math.max(...able.map(x => x.v));
  return able.filter(x => x.v === top).map(x => x.i);
}

// ---------- the players picked so far, kept for this tab ----------
const KEY = 'md27.compare';
let mem = '';
export const picks = () => { try { return parse(sessionStorage.getItem(KEY)); } catch (e) { return parse(mem); } };
export function setPicks(list) {
  mem = format(list.slice(0, MAX));
  try { sessionStorage.setItem(KEY, mem); } catch (e) { /* private window: kept until the page closes */ }
  if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('md:compare'));
}
export const picked = (id, s = '') => picks().some(p => p.id === id && p.s === s);
// Adds or removes a pick. False when the list is full.
export function togglePick(id, s = '') {
  const list = picks(), rest = list.filter(p => !(p.id === id && p.s === s));
  if (rest.length === list.length && list.length >= MAX) return false;
  setPicks(rest.length === list.length ? [...list, { id, s }] : rest);
  return true;
}
