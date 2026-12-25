// How deep the 2027 class is at each position: who stands among the first 32, 64 and 100 of the public boards, next to the positions that the last ten
// drafts took there (data/class_depth.json, made by pipeline/class_depth.py). Pure. Tests: tests/depth.test.js
//
//   depthOf(D)       null without the file or without 100 ranked players, or one row per position: {group, at, best}
//     at             one entry per count: {first, now, usual, least, most, leastIn, mostIn, off}. now: someone who may stay in college counts by his chance to
//                    enter, and takes up as much of a place. usual: the average of the ten drafts. leastIn, mostIn: the years of the least and the most
//     off            1 or -1 when now is further from usual than boards this long before a draft are off by themselves (the file's `miss`), else 0
//     best           his position's first players on the boards
//   depthText(rows)  'Deeper than usual: quarterbacks. Thinner: running backs and tight ends.'
//   cellText(group, x)  one entry in words, for the hover box
import { posPlural } from './ui/fmt.js';

const BEST = 4;
const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
const list = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export function depthOf(D) {
  const C = D.class_depth, ranked = D.prospects.filter(p => p.consensus_rank != null).sort((a, b) => a.consensus_rank - b.consensus_rank);
  if (!C || ranked.length < C.first.at(-1)) return null;
  const now = Object.fromEntries(Object.keys(C.counts).map(g => [g, C.first.map(() => 0)]));
  let place = 0;
  for (const p of ranked) {
    const next = place + (p.p_declare ?? 1);
    if (now[p.group]) C.first.forEach((n, i) => { now[p.group][i] += Math.max(0, Math.min(next, n) - place); });
    place = next;
  }
  return Object.entries(C.counts).map(([group, years]) => ({
    group, best: ranked.filter(p => p.group === group).slice(0, BEST),
    at: C.first.map((first, i) => {
      const past = years.map(y => y[i]), usual = mean(past), least = Math.min(...past), most = Math.max(...past), when = n => C.years.filter((_, k) => past[k] === n);
      return { first, now: now[group][i], usual, least, most, leastIn: when(least), mostIn: when(most), off: Math.abs(now[group][i] - usual) > C.miss[i] ? Math.sign(now[group][i] - usual) : 0 };
    }),
  }));
}

export function depthText(rows) {
  const names = way => rows.filter(r => r.at.some(x => x.off === way) && !r.at.some(x => x.off === -way)).map(r => posPlural(r.group).toLowerCase());
  const more = names(1), fewer = names(-1);
  return more.length + fewer.length ? [more.length && `Deeper than usual: ${list(more)}.`, fewer.length && `${more.length ? 'Thinner' : 'Thinner than usual'}: ${list(fewer)}.`].filter(Boolean).join(' ') : 'About as deep as usual at every position.';
}

const some = years => (years.length > 3 ? `${years.length} times` : list(years));
export const cellText = (group, x) => `${x.now.toFixed(1)} ${posPlural(group).toLowerCase()} among the first ${x.first} of the boards now. The last ten drafts had ${x.usual.toFixed(1)} on average, from ${x.least} (${some(x.leastIn)}) to ${x.most} (${some(x.mostIn)}).`;
