// Lists of the 2027 class as Excel files: the Big Board as it is filtered and sorted, and your own board. Pure (tests/class-export.test.js);
// ui/export.js saves the file.
//
//   classFile(D, list, facts, mine) -> [sheets] for xlsx.js workbook().   facts: [[label, text]] about the list
//     mine: your saved data (store.get()) for My Board, whose order is `list`. It adds your rank, tiers, grades and notes. The Big Board gets a sheet
//     about how deep each position is
//   watchFile(D, games, stars, facts) -> [sheets]: who to watch in which college game (field() of college-games.js, players filtered)
//   simsFile(D, sims) -> [sheets]: where each player went in the simulated drafts (shared.sims), and each team's first picks
import { find } from './ui/glossary.js';
import { GAME, posName, posPlural, reported, dateLong, localDay, clock } from './ui/fmt.js';
import { sitsOut } from './college-games.js';
import { moveOf } from './moves.js';
import { depthOf } from './depth.js';
import { mockOf } from './mocks.js';
import { ownCalls } from './draft-export.js';

const pc = x => (x == null ? null : Math.round(100 * x));
const num = v => (v === '' || v == null ? null : +v);
const average = g => { const v = Object.values(g ?? {}).map(num).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const of = (key, label, width, type) => ({ label, width, type, means: find(key).text, src: find(key).src });
// The experts' mock drafts, in every list of players
const mockCols = D => (D.mocks?.sources?.length ? [[of('mock.in', `Expert mock drafts, of ${D.mocks.sources.length}`, 10, 0), p => mockOf(D, p).n], [of('mock.avg', 'Experts, average pick', 9, 1), p => mockOf(D, p).avg]] : []);

export function classFile(D, list, facts = [], mine = null) {
  const boards = D.meta.boards ?? [], at = new Map(list.map((p, i) => [p.id, i + 1]));
  let tier = '';
  // The older list of each board, and the newer one too when it is not in the consensus
  const past = (D.board_moves?.sources ?? []).flatMap((s, i) => [['from', 0], ...(boards.some(b => b.label === s.label) ? [] : [['to', 1]])].map(([k, n]) =>
    [{ label: `${s.label}, ${s[k]}`, width: 13, type: 0, means: `His rank on this public board on ${s[k]}, to see who rose and who fell. Empty when it did not list him.`, src: `Published by ${s.label}` }, p => D.board_moves.players[p.id]?.[i]?.[n]]));
  const tiers = new Map(mine ? list.map(p => [p.id, tier = mine.tiers[p.id] || tier]) : []);
  // [column, value of a player]
  const C = [
    ...(mine ? [[{ label: 'My rank', width: 7, type: 0 }, p => at.get(p.id)]] : []),
    [{ label: 'Player', width: 24 }, p => p.name], [{ label: 'Position', width: 9 }, p => p.group], [{ label: 'School', width: 20 }, p => p.school],
    ...(mine ? [[{ label: 'Tier', width: 14 }, p => tiers.get(p.id) || null], [of('diff', 'Difference', 10, 0), p => (p.consensus_rank ? p.consensus_rank - at.get(p.id) : null)],
      [{ label: 'My grade', width: 8, type: 1, means: 'The average of the trait grades you gave him, 1 to 10.' }, p => average(mine.grades[p.id])], [{ label: 'My note', width: 44, type: 'wrap' }, p => String(mine.notes[p.id] ?? '').trim() || null]] : []),
    [of('board rank', 'Board', 8, 0), p => p.board_rank], [of('consensus', 'Consensus', 10, 0), p => p.consensus_rank],
    ...boards.map(b => [{ label: b.label, width: 13, type: 0, means: `His rank on this public board, ${b.date}. Empty when it does not list him.`, src: `Published by ${b.label}` }, p => p.board_ranks?.[b.label]]),
    ...past, ...(past.length ? [[{ label: 'Rise or fall', width: 9, type: 2, means: 'How often his rank halved from the older list to the newer one, on average over the boards: 1 from 100 to 50 or from 10 to 5, -1 the other way round. A board he fell off counts as the place after its last one.', src: 'Computed from the ranks' }, p => moveOf(D, p)?.up]] : []),
    ...mockCols(D), [of('model rank', 'Model rank', 8, 0), p => p.model_rank], [of('expected pick', 'Expected pick', 9, 0), p => Math.round(p.mid_pick)],
    [of('drafted if he declares', 'Drafted if he declares, %', 11, 0), p => pc(p.p_taken)], [of('declares for 2027', 'Declares, %', 9, 0), p => pc(p.p_declare)],
    [{ label: 'Said by', width: 30, means: 'Who reported that he enters the draft, or your own call. Empty when the chance is an estimate.' }, p => (p.decision ? reported(p.decision) : null)],
    [of('all-star game', 'All-star game', 12), p => GAME[p.invite]],
    [{ label: 'College season', width: 8, type: 0, means: 'His class year: 3 is a junior, 4 a senior.' }, p => p.class_year], [{ label: 'Height, inches', width: 8, type: 0 }, p => p.height || null], [{ label: 'Weight, pounds', width: 8, type: 0 }, p => p.weight || null],
    [{ label: 'Flags', width: 60, type: 'wrap', means: 'What to look into, from the rosters, his seasons and what was reported. A flag asks a question, it is no verdict.' }, p => p.flags?.join('. ') || null],
  ];
  const depth = mine ? null : depthOf(D), deep = depth && { name: 'Depth', filter: false, freeze: 1, rows: depth.map(r => [posPlural(r.group), ...r.at.flatMap(x => [x.now, x.usual, x.least, x.most])]),
    cols: [{ label: 'Position', width: 20 }, ...D.class_depth.first.flatMap(n => [['2027 class', 1], ['usually', 1], ['fewest', 0], ['most', 0]].map(([what, type]) => ({ label: `First ${n}, ${what}`, width: 11, type })))] };
  const about = { name: 'About', filter: false, freeze: 0, cols: [{ label: 'About this file', width: 30, type: 'bold' }, { label: '', width: 96, type: 'wrap' }, { label: '', width: 40, type: 'wrap' }], rows: [['Players', list.length], ...facts,
    ['Boards and team data', `Built ${dateLong(D.meta.built)}.`], ...(D.class_built ? [['Class', `Made from your PFF files on ${dateLong(D.class_built)}. PFF licensed its data to you, so keep this file private.`]] : []), [],
    { head: ['Column', 'What it means', 'Where it comes from'] }, ...C.filter(([c]) => c.means).map(([c]) => [c.label, c.means, c.src ?? '']),
    ...(deep ? [['Sheet Depth', find('depth').text, find('depth').src]] : []), ['Positions', [...new Set(list.map(p => p.group))].map(g => `${g}: ${posName(g).toLowerCase()}`).join(', ')]] };
  return [{ name: mine ? 'My board' : 'Big Board', freeze: 2 + (mine ? 1 : 0), cols: C.map(([c]) => c), rows: list.map(p => C.map(([, v]) => v(p) ?? null)) }, ...(deep ? [deep] : []), about];
}

export function simsFile(D, s) {
  const team = t => D.teams.teams[t]?.name ?? t, P = i => D.prospects[i], experts = mockCols(D);
  const cols = [{ label: 'Player', width: 24 }, { label: 'Position', width: 9 }, { label: 'School', width: 20 }, of('board rank', 'Board', 8, 0), of('consensus', 'Consensus', 10, 0), ...experts.map(([c]) => c),
    { label: 'Average pick', width: 9, type: 1, means: 'The middle of all his picks, counting only the drafts in which he was taken.' }, { label: 'Middle pick', width: 9, type: 0, means: 'Half of his picks came earlier, half later.' },
    { label: 'Earliest tenth', width: 9, type: 0, means: 'In one draft of ten he went at this pick or earlier.' }, { label: 'Latest tenth', width: 9, type: 0, means: 'In one draft of ten he went at this pick or later.' },
    { label: 'Round 1, %', width: 9, type: 1, means: 'How many of the drafts had him in round 1.' }, { label: 'Drafted, %', width: 9, type: 1, means: 'How many of the drafts had him taken at all. It counts the drafts in which he stayed in college.' },
    ...[1, 2, 3].flatMap(n => [{ label: `Team ${n}`, width: 22, ...(n > 1 ? {} : { means: 'The teams that took him most often, with how many of all drafts it was.' }) }, { label: `Team ${n}, %`, width: 8, type: 1 }])];
  const rows = s.summary.filter(x => x.mean != null).sort((a, b) => a.mean - b.mean).map(x => { const p = P(x.i); return [p.name, p.group, p.school, p.board_rank, p.consensus_rank, ...experts.map(([, v]) => v(p)), x.mean, x.p50, x.p10, x.p90, 100 * x.r1, 100 * x.drafted,
    ...[0, 1, 2].flatMap(n => (x.teams[n] ? [team(x.teams[n][0]), 100 * x.teams[n][1]] : [null, null]))]; });
  const firsts = Object.entries(s.firstPick).flatMap(([t, m]) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([i, c], n) => [team(t), n + 1, P(+i).name, P(+i).group, P(+i).school, 100 * c / s.n]))
    .sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]);
  const about = { name: 'About', filter: false, freeze: 0, cols: [{ label: 'About this file', width: 30, type: 'bold' }, { label: '', width: 96, type: 'wrap' }], rows: [['Drafts', s.n], ...(s.day ? [['Run on', dateLong(s.day)]] : []),
    ['Options', `${s.allDeclare ? 'Every undecided player declared' : 'Undecided players declared by chance'}. AI trades were ${s.trades ? 'on' : 'off'}.`], ...ownCalls(D, (s.calls ?? '') !== (D.calls ?? ''), 'this run'), ['Kind of numbers', 'Computed: from full mock drafts with the AI picking for every team.'],
    ['Boards and team data', `Built ${dateLong(D.meta.built)}.`], ...(D.class_built ? [['Class', `Made from your PFF files on ${dateLong(D.class_built)}. PFF licensed its data to you, so keep this file private.`]] : []), [],
    { head: ['Column', 'What it means'] }, ...cols.filter(c => c.means).map(c => [c.label, c.means])] };
  return [{ name: 'Players', cols, rows }, { name: 'First picks', cols: [{ label: 'Team', width: 24 }, { label: 'No.', width: 6, type: 0 }, { label: 'Player', width: 24 }, { label: 'Position', width: 9 }, { label: 'School', width: 20 }, { label: 'Share of drafts, %', width: 10, type: 1 }], rows: firsts }, about];
}

// One row for every player and game, in the order of the screen
export function watchFile(D, games, stars, facts = []) {
  const cols = [{ label: 'Date', width: 11, type: 'date' }, { label: 'Kick-off', width: 10, means: 'On the clock of this computer.', src: 'Published by cfbfastR' }, { label: 'Game', width: 34 }, { label: 'Round', width: 20 }, { label: 'Where', width: 32 },
    { label: 'Player', width: 24 }, { label: 'Position', width: 9 }, { label: 'School', width: 20 }, { label: 'Opponent', width: 20 }, of('board rank', 'Board', 8, 0), { label: 'Plays', width: 10, means: 'Out: he does not play. In doubt: he is on the injury report, or has not said. Empty when nothing was reported.', src: 'Published by the source on his row' },
    { label: 'Why', width: 40 }, { label: 'Reported by', width: 26 }];
  const why = p => { const x = sitsOut(D, p); return x ? [x.out ? 'Out' : 'In doubt', x.note, `${x.source}, ${dateLong(x.date)}`] : [null, null, null]; };
  const rows = [...games.flatMap(g => g.sides.flatMap((s, i) => s.players.map(p => [localDay(g.at), g.tbd ? null : clock(g.at), g.name, g.round || null, g.where, p.name, p.group, p.school, g.sides[1 - i].school, p.board_rank, ...why(p)]))),
    ...stars.flatMap(s => s.players.map(p => [s.at ? localDay(s.at) : s.day, s.at ? clock(s.at) : null, GAME[s.game], 'All-star game', s.where, p.name, p.group, p.school, null, p.board_rank, null, null, null]))];
  const about = { name: 'About', filter: false, freeze: 0, cols: [{ label: 'About this file', width: 30, type: 'bold' }, { label: '', width: 96, type: 'wrap' }, { label: '', width: 40, type: 'wrap' }], rows: [['Players', rows.length], ...facts, [],
    { head: ['Column', 'What it means', 'Where it comes from'] }, ...cols.filter(c => c.means).map(c => [c.label, c.means, c.src ?? ''])] };
  return [{ name: 'Games to watch', cols, rows }, about];
}
