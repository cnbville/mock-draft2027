// How he did against the strong teams: his games against opponents from a power conference next to all his other ones, added up from his
// game lines (tracker.js history()). For FCS seasons the strong opponents are the FBS teams. Pure (tests/splits.test.js).
//
//   strongTest(T, lg)                 (team id, season) => true or false; null when it can't be said (unknown opponent, all-star team), or for the NFL
//   strongWords(lg)                   'power conference teams' or 'FBS teams'
//   against(T, seasons, group)        { cols, strong, rest, unknown } or null when he has no games by week in this stat group.
//     seasons: some of history()'s rows, all at the same level, for example one season or his whole career there
//     strong, rest: { games, v }      v: one value per column of cols (the stats PFF keeps by game). Counting stats are added up and rates worked
//                                     out again, as in totals(). A grade is the average of his game grades, each game counted by his plays in it:
//                                     PFF has no grade for half a season, so compare it with the other half, not with his season grade
//     unknown: games left out because the opponent is not known
import { confOf, totals } from './tracker.js';

export const strongWords = lg => (lg === 'fcs' ? 'FBS teams' : 'power conference teams');
export function strongTest(T, lg) {
  if (lg === 'nfl') return null;
  const from = lg === 'fcs' ? 1 : 2;      // confs: [first season, name, tier], tier 2 is a power conference that season and 1 the rest of the FBS
  return (f, season) => { const t = T.meta.teams.ncaa[f], c = confOf(t, season); return !c || t.star ? null : c[2] >= from; };
}

// What one game weighs in an average, by stat group: [columns, his plays of that kind]. Everything PFF keeps by game that can't be added up
const by = (...keys) => (at, line) => keys.reduce((a, k) => a + (line[at[k]] ?? 0), 0);
const AVERAGE = {
  off: [[['grade'], by('snaps')]],
  pass: [[['grade', 'ttt'], by('db')], [['adot'], by('att')]],
  rush: [[['grade'], by('att')]],
  rec: [[['grade'], by('routes')], [['adot'], by('tgt')]],
  block: [[['pb_grade'], by('pb_snaps')], [['rb_grade'], by('rb_snaps')]],
  def: [[['grade', 'rd_grade', 'pr_grade', 'cov_grade'], by('snaps')]],
  kick: [[['grade'], by('fga', 'xpa')]],
  punt: [[['grade', 'avg', 'net', 'hang'], by('att')]],
  ret: [[['grade'], by('kr', 'pr')]],
};
function average(lines, i, plays) {
  let sum = 0, n = 0;
  for (const l of lines) { const w = plays(l); if (l[i] != null && w > 0) { sum += l[i] * w; n += w; } }
  return n ? sum / n : null;
}

export function against(T, seasons, group) {
  const { cols: all, game } = T.meta.groups[group], cols = game.map(k => all.find(c => c[0] === k)), at = Object.fromEntries(game.map((k, i) => [k, i]));
  const side = { strong: [], rest: [] };
  let unknown = 0;
  for (const { lg, season, line } of seasons) {
    const strong = strongTest(T, lg);
    if (!strong || line.only) continue;
    for (const [, team, opp, , , , , st] of line.w ?? []) {
      if (!st[group] || T.meta.teams.ncaa[team]?.star) continue;      // his all-star game is no test against anybody's team
      const s = opp ? strong(opp, season) : null;
      if (s == null) unknown++; else side[s ? 'strong' : 'rest'].push(st[group]);
    }
  }
  if (!side.strong.length && !side.rest.length) return null;
  const add = lines => {
    const v = lines.length ? totals(lines, cols, group) : cols.map(() => null);
    for (const [keys, plays] of AVERAGE[group] ?? []) for (const k of keys) if (k in at) v[at[k]] = average(lines, at[k], l => plays(at, l));
    return { games: lines.length, v };
  };
  return { cols, strong: add(side.strong), rest: add(side.rest), unknown };
}
