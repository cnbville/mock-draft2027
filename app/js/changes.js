// A season against the one right before it, for "Against last season" in Search by stats: who broke out and who fell off (computed).
// Pure except for reading the files, tests/changes.test.js.
//
//   againstLast(T, group, picks)   one row for everybody who played in a picked season and in the one before it, at the levels of the picks:
//                                  {...his row of that season, was: his row of the season before, v: {key: change}}. picks: [{lg, season}]
//   changes(rows, picks, cols)     the same from tracker.js leaders() rows (pure)
//   valueOf(r, col)                a season's number as it is compared: counting stats per game, so seasons of different length compare
//   passing(rows, conds, pos, cols)  the stat filters of tracker.js applyFilters(), with when: which season a filter looks at, one of WHEN
//   whenOf(cond, cols)             what it looks at when nothing was chosen: playing time and other counts in both seasons, a rate or a grade in the newer one
import { isCount } from './compare.js';
import { leaders, applyFilters, statOf, plays } from './tracker.js';

export const WHEN = [['both', 'in both seasons'], ['now', 'in the newer season'], ['was', 'in the season before'], ['change', 'as a change']];
export const whenOf = (cond, cols) => cond.when ?? (isCount(cols.find(c => c[0] === cond.key)) ? 'both' : 'now');
export const valueOf = (r, col) => statOf(r, col[0], isCount(col));

export function changes(rows, picks, cols) {
  const want = new Set(picks.map(p => `${p.lg}${p.season}`)), at = new Map(rows.map(r => [`${r.season}.${r.id}`, r])), out = [];
  for (const r of rows) {
    const was = want.has(`${r.lg}${r.season}`) && at.get(`${r.season - 1}.${r.id}`);
    if (!was) continue;
    const v = {};
    for (const c of cols) { const a = valueOf(was, c), b = valueOf(r, c); v[c[0]] = a == null || b == null ? null : Math.round((b - a) * 1e6) / 1e6; }
    out.push({ ...r, now: r, was, v });
  }
  return out;
}

export async function againstLast(T, group, picks) {
  const levels = new Set(picks.map(p => p.lg)), years = new Set(picks.map(p => p.season)), before = T.meta.seasons.filter(s => levels.has(s.lg) && years.has(s.season + 1) && !picks.includes(s));
  return changes(await leaders(T, group, [...picks, ...before]), picks, T.meta.groups[group].cols);
}

const SIDE = { both: ['now', 'was'], now: ['now'], was: ['was'], change: [null] };
export function passing(rows, conds, pos, cols) {
  let left = pos ? rows.filter(r => plays(r.pos, pos)) : rows;
  for (const c of conds) for (const side of SIDE[whenOf(c, cols)]) { const ok = new Set(applyFilters(side ? left.map(r => r[side]) : left, [c])); left = left.filter(r => ok.has(side ? r[side] : r)); }
  return left;
}
