// What everybody measured, ran and jumped at the NFL combine: app/data/combine.json (pipeline/combine.py), joined to the players in the PFF files.
//
//   TESTS             [[key, label, unit]], size first. Explained in the glossary as combine.<key>
//   loadCombine()     {read, years, rows, of(p)}. Loaded when a page first asks for it. null when it can't be read
//     rows            [{year, id, name, pos, group, college, round, no, team, v: {key: value or null}, pct, score}], round 0 is undrafted and null not known
//     of(p)           his row, or null when he was not there
//   join(data, index) the same from the two files (pure, tests/combine.test.js)
//     pct             {key: percentile 1 to 99} against everybody of his position group since 2000. High is always the good side, so a fast time is a high one
//     score           0 to 10, the average of his percentiles. null with fewer than three tests: his size alone says nothing about how he moves
//   show(key, v)      6'3", 4.42, 10'4"
//   event(year)       'Combine 2023'. 2021 had none, so those are the players' own pro days
import { norm } from './names.js';
import { loadTracker } from './tracker.js';

export const TESTS = [['height', 'Height', ''], ['weight', 'Weight', 'lb'], ['forty', '40-yard dash', 's'], ['vertical', 'Vertical jump', ''],
  ['broad_jump', 'Broad jump', ''], ['bench', 'Bench press', 'reps'], ['cone', '3-cone drill', 's'], ['shuttle', 'Short shuttle', 's']];
export const LOW = new Set(['forty', 'cone', 'shuttle']);      // here the small number is the good one
const KEYS = ['year', 'id', 'name', 'pos', 'group', 'college', 'round', 'no', 'team'], SIZE = new Set(['height', 'weight']), NEED = 3;
const bare = s => norm(s).replace(/ (jr|sr|ii|iii|iv|v)$/, '');
// Positions one man can have in the two lists. A name alone also fits a guard and a cornerback
const MIX = [['T', 'G', 'C', 'LS'], ['ED', 'DI', 'LB'], ['LB', 'S', 'CB'], ['HB', 'FB', 'TE', 'WR'], ['TE', 'LS', 'LB'], ['K', 'P']];
const near = (a, b) => a === b || !a || !b || MIX.some(m => m.includes(a) && m.includes(b));

export const event = year => (year === 2021 ? 'Pro day 2021' : `Combine ${year}`);
const feet = n => `${Math.floor(n / 12)}'${+(n % 12).toFixed(1)}"`;
export const show = (key, v) => (v == null ? null : key === 'height' || key === 'broad_jump' ? feet(v) : key === 'vertical' ? `${+v}"` : ['forty', 'cone', 'shuttle'].includes(key) ? v.toFixed(2) : String(v));

// table: the 101 percentiles of his group. Somebody level with many others gets the middle of them
function percentile(table, v, low) {
  let under = 0, level = 0;
  for (const q of table) if (q < v) under++; else if (q === v) level++;
  const p = 100 * (under + level / 2) / table.length;
  return Math.max(1, Math.min(99, Math.round(low ? 100 - p : p)));
}

export function join(data, index) {
  const at = KEYS.length, rows = data.rows.map(r => {
    const v = Object.fromEntries(data.tests.map((t, i) => [t, r[at + i]])), row = Object.fromEntries(KEYS.map((k, i) => [k, r[i]])), table = data.groups[row.group] ?? {}, pct = {};
    for (const [k] of TESTS) if (v[k] != null && table[k]) pct[k] = percentile(table[k], v[k], LOW.has(k));
    const all = Object.entries(pct), tests = all.filter(([k]) => !SIZE.has(k)).length;
    return { ...row, v, pct, score: tests < NEED ? null : all.reduce((a, [, n]) => a + n, 0) / all.length / 10 };
  });
  // Those without PFF's id: by name, when he left college the season before or came into the NFL that year, and the position or the school fits
  const byId = new Map(index.map(p => [p.id, p])), mine = new Map(), named = new Map();
  for (const r of rows) if (byId.has(r.id)) mine.set(r.id, r);
  for (const p of index) if (!mine.has(p.id)) named.set(bare(p.name), [...named.get(bare(p.name)) ?? [], p]);
  for (const r of rows) {
    if (byId.has(r.id)) continue;
    const hit = (named.get(bare(r.name)) ?? []).filter(p => !mine.has(p.id) && (p.draft === r.year || p.pro[0] === r.year || Math.max(...p.fbs, ...p.fcs) === r.year - 1) && (near(p.pos, r.pos) || p.schools.includes(r.college)));
    r.id = hit.length === 1 ? hit[0].id : 0;
    if (r.id) mine.set(r.id, r);
  }
  for (const [id, r] of mine) r.pos = byId.get(id).pos || r.pos;
  return { read: data.read, years: [...new Set(rows.map(r => r.year))].sort((a, b) => b - a), rows, of: p => mine.get(p.id) ?? null };
}

let loading = null;
export function loadCombine() {
  loading ??= (async () => {
    try {
      const [T, r] = await Promise.all([loadTracker(), fetch('data/combine.json')]);
      return r.ok ? join(await r.json(), T?.index ?? []) : null;
    } catch (e) { console.error(e); return null; }
  })();
  return loading;
}
