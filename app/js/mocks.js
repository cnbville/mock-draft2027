// What the experts' mock drafts say, next to our own simulations (data/mocks.json, made by pipeline/mocks.py). They only cover round 1. Pure.
// Tests: tests/mocks.test.js
//
//   mockOf(D, p)          null without lists, or {n, of, avg, mid, best, worst, teams: [[team, how many]]}
//     n, of               how many lists have him in round 1, of how many
//     avg, best, worst    his picks in those lists
//     mid                 the middle over all lists, or null when at least half of them leave him out
//   mocksOf(D, team)      [{p, n, avg}]: whom the lists give a team, most often first. n: how many lists
//   saidOf(D, p, team, nick) a sentence for the pick of a mock draft: '7 of 8 expert mock drafts have him in round 1, between picks 5 and 14, 2 of them with the Jets.'
//   gapsOf(D, sims, many) {experts, ours}: whom they take much earlier than our drafts, and the other way round. [{p, m, s, up}], the biggest
//                         difference first. s: his line in sims.summary
//   spanOf(D)             'December 14 to 23', the dates of the lists
import { dateLong } from './ui/fmt.js';

const LATER = 40;           // where "not in round 1" counts for the difference
const FAR = 0.3;            // from here on it is worth a line: 12 against 17, or 20 against 27
const place = pick => Math.log2(Math.min(LATER, pick) + 6);      // so one or two picks at the very top are no big difference

export function mockOf(D, p) {
  const of = D.mocks?.sources?.length;
  if (!of) return null;
  const { picks = [], teams = {} } = D.mocks.players[p.id] ?? {}, n = picks.length;
  if (!n) return { n, of, avg: null, mid: null, best: null, worst: null, teams: [] };
  const all = [...picks, ...Array(of - n).fill(Infinity)], mid = (all[(of - 1) >> 1] + all[of >> 1]) / 2;
  return { n, of, avg: picks.reduce((a, b) => a + b, 0) / n, mid: Number.isFinite(mid) ? mid : null, best: picks[0], worst: picks[n - 1], teams: Object.entries(teams).sort((a, b) => b[1] - a[1]) };
}

export function mocksOf(D, team) {
  return Object.keys(D.mocks?.players ?? {}).map(id => D.byId.get(+id)).filter(p => p && D.mocks.players[p.id].teams[team])
    .map(p => ({ p, n: D.mocks.players[p.id].teams[team], avg: mockOf(D, p).avg })).sort((a, b) => b.n - a.n || a.avg - b.avg);
}

export function saidOf(D, p, team, nick) {
  const m = mockOf(D, p);
  if (!m) return '';
  if (!m.n) return `None of the ${m.of} expert mock drafts has him in round 1.`;
  const own = m.teams.find(([t]) => t === team)?.[1] ?? 0, who = !own ? '' : m.n === 1 ? `, with the ${nick}` : `, ${own === m.n ? 'all' : own} of them with the ${nick}`;
  return `${m.n === m.of ? 'All' : `${m.n} of`} ${m.of} expert mock drafts ${m.n === 1 ? 'has' : 'have'} him in round 1, ${m.best === m.worst ? `at pick ${m.best}` : `between picks ${m.best} and ${m.worst}`}${who}.`;
}

export function gapsOf(D, sims, many = 6) {
  const all = (D.mocks?.sources?.length ? sims.summary : []).filter(s => s.p50 != null).map(s => {
    const p = D.prospects[s.i], m = mockOf(D, p);
    return { p, m, s, up: place(s.p50) - place(m.mid ?? LATER) };
  }).sort((a, b) => b.up - a.up || a.p.board_rank - b.p.board_rank);
  return { experts: all.filter(x => x.up >= FAR).slice(0, many), ours: all.filter(x => x.up <= -FAR).reverse().slice(0, many) };
}

export function spanOf(D) {
  const days = (D.mocks?.sources ?? []).map(s => s.date).sort(), [a, b] = [days[0], days.at(-1)].map(x => (x ? dateLong(x).replace(/,? \d{4}$/, '') : ''));
  return !days.length || a === b ? a : a.split(' ')[0] === b.split(' ')[0] ? `${a} to ${b.split(' ')[1]}` : `${a} to ${b}`;
}
