// Next to drafted players: a college season against the last college seasons of the players at his position who have left, apart by the round
// they were drafted in (computed). Pure, tests/tiers.test.js.
//
//   tiers(rows, me, opts)   {key, min, from, to, groups: [{label, n, beat}], stats: [{key, mine, of: [{beat, mid, low, high}]}]}, with one `of` per
//                           group, or null when too few of them were drafted
//     rows, me              tracker.js leaders() at his level and position, every season; and his row
//     opts                  {group, keys: the stats, went(row): his round, 0 when he was not drafted, null when he is still in college or it is
//                           not known}
//
// Everybody counts once, with his last season at this level in which he played enough. beat is how many of 100 his season is better than, ties
// counted half; for a whole group it is the average over the stats, which all groups have in common. low and high hold the middle half.
import { lowGood } from './tracker.js';
import { sample } from './compare.js';

export const FEW = 8;      // a group with fewer players says too little, so it joins the next one
const ROUNDS = [[1, 1], [2, 3], [4, 7]];
const words = ({ from, to }) => (from === 1 && to === 7 ? 'Drafted' : from === to ? `Round ${from}` : `Rounds ${from}-${to}`);

export function tiers(rows, me, { group, keys, went }) {
  const years = new Map(), last = new Map();
  for (const r of rows) if (r.pos === me.pos) years.get(r.season)?.push(r) ?? years.set(r.season, [r]);
  for (const list of years.values()) {
    const { key, min } = sample(list, group);
    for (const r of list) if (r.id !== me.id && r.v[key] >= min && !(last.get(r.id)?.season > r.season)) last.set(r.id, r);
  }
  const parts = ROUNDS.map(([from, to]) => ({ from, to, list: [] })), not = [];
  for (const r of last.values()) {
    const round = went(r);
    if (round != null) (round ? parts.find(p => round <= p.to).list : not).push(r);
  }
  for (let i = parts.findIndex(p => p.list.length < FEW); i >= 0 && parts.length > 1; i = parts.findIndex(p => p.list.length < FEW)) {
    const at = Math.min(i, parts.length - 2), [a, b] = parts.slice(at, at + 2);
    parts.splice(at, 2, { from: a.from, to: b.to, list: [...a.list, ...b.list] });
  }
  if (parts[0].list.length < FEW) return null;
  const all = [...parts.map(p => ({ label: words(p), list: p.list })), ...(not.length < FEW ? [] : [{ label: 'Not drafted', list: not }])];
  const stats = keys.map(key => {
    const mine = me.v[key], low = lowGood(group, key);
    if (mine == null) return null;
    const of = all.map(({ list }) => {
      const v = list.map(r => r.v[key]).filter(x => x != null).sort((a, b) => a - b);
      if (v.length < FEW) return null;
      const at = q => { const i = q * (v.length - 1), k = Math.floor(i); return v[k] + ((v[k + 1] ?? v[k]) - v[k]) * (i - k); };
      return { beat: v.reduce((a, x) => a + (x === mine ? 0.5 : (low ? x > mine : x < mine) ? 1 : 0), 0) / v.length * 100, mid: at(0.5), low: at(0.25), high: at(0.75) };
    });
    return of.every(Boolean) ? { key, mine, of } : null;
  }).filter(Boolean);
  if (!stats.length) return null;
  const used = all.flatMap(a => a.list.map(r => r.season)), now = sample(rows.filter(r => r.season === me.season && r.pos === me.pos), group);
  return { key: now.key, min: now.min, from: Math.min(...used), to: Math.max(...used),
    groups: all.map((a, i) => ({ label: a.label, n: a.list.length, beat: stats.reduce((x, s) => x + s.of[i].beat, 0) / stats.length })), stats };
}
