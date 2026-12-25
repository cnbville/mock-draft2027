// Lists of the 2027 class as Excel files: the Big Board as it is filtered and sorted, and your own board. Pure (tests/class-export.test.js);
// ui/export.js saves the file.
//
//   classFile(D, list, facts, mine) -> [sheets] for xlsx.js workbook().   facts: [[label, text]] about the list
//     mine: your saved data (store.get()) for My Board, whose order is `list`. It adds your rank, tiers, grades and notes
import { find } from './ui/glossary.js';
import { GAME, posName, reported, dateLong } from './ui/fmt.js';

const pc = x => (x == null ? null : Math.round(100 * x));
const num = v => (v === '' || v == null ? null : +v);
const average = g => { const v = Object.values(g ?? {}).map(num).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const of = (key, label, width, type) => ({ label, width, type, means: find(key).text, src: find(key).src });

export function classFile(D, list, facts = [], mine = null) {
  const boards = D.meta.boards ?? [], at = new Map(list.map((p, i) => [p.id, i + 1]));
  let tier = '';
  const tiers = new Map(mine ? list.map(p => [p.id, tier = mine.tiers[p.id] || tier]) : []);
  // [column, value of a player]
  const C = [
    ...(mine ? [[{ label: 'My rank', width: 7, type: 0 }, p => at.get(p.id)]] : []),
    [{ label: 'Player', width: 24 }, p => p.name], [{ label: 'Position', width: 9 }, p => p.group], [{ label: 'School', width: 20 }, p => p.school],
    ...(mine ? [[{ label: 'Tier', width: 14 }, p => tiers.get(p.id) || null], [of('diff', 'Difference', 10, 0), p => (p.consensus_rank ? p.consensus_rank - at.get(p.id) : null)],
      [{ label: 'My grade', width: 8, type: 1, means: 'The average of the trait grades you gave him, 1 to 10.' }, p => average(mine.grades[p.id])], [{ label: 'My note', width: 44, type: 'wrap' }, p => String(mine.notes[p.id] ?? '').trim() || null]] : []),
    [of('board rank', 'Board', 8, 0), p => p.board_rank], [of('consensus', 'Consensus', 10, 0), p => p.consensus_rank],
    ...boards.map(b => [{ label: b.label, width: 13, type: 0, means: `His rank on this public board, ${b.date}. Empty when it does not list him.`, src: `Published by ${b.label}` }, p => p.board_ranks?.[b.label]]),
    [of('model rank', 'Model rank', 8, 0), p => p.model_rank], [of('expected pick', 'Expected pick', 9, 0), p => Math.round(p.mid_pick)],
    [of('drafted if he declares', 'Drafted if he declares, %', 11, 0), p => pc(p.p_taken)], [of('declares for 2027', 'Declares, %', 9, 0), p => pc(p.p_declare)],
    [{ label: 'Said by', width: 30, means: 'Who reported that he enters the draft. Empty when the chance is an estimate.' }, p => (p.decision ? reported(p.decision) : null)],
    [of('all-star game', 'All-star game', 12), p => GAME[p.invite]],
    [{ label: 'College season', width: 8, type: 0, means: 'His class year: 3 is a junior, 4 a senior.' }, p => p.class_year], [{ label: 'Height, inches', width: 8, type: 0 }, p => p.height || null], [{ label: 'Weight, pounds', width: 8, type: 0 }, p => p.weight || null],
    [{ label: 'Flags', width: 60, type: 'wrap', means: 'What to look into, from the rosters, his seasons and what was reported. A flag asks a question, it is no verdict.' }, p => p.flags?.join('. ') || null],
  ];
  const about = { name: 'About', filter: false, freeze: 0, cols: [{ label: 'About this file', width: 30, type: 'bold' }, { label: '', width: 96, type: 'wrap' }, { label: '', width: 40, type: 'wrap' }], rows: [['Players', list.length], ...facts,
    ['Boards and team data', `Built ${dateLong(D.meta.built)}.`], ...(D.class_built ? [['Class', `Made from your PFF files on ${dateLong(D.class_built)}. PFF licensed its data to you, so keep this file private.`]] : []), [],
    { head: ['Column', 'What it means', 'Where it comes from'] }, ...C.filter(([c]) => c.means).map(([c]) => [c.label, c.means, c.src ?? '']),
    ['Positions', [...new Set(list.map(p => p.group))].map(g => `${g}: ${posName(g).toLowerCase()}`).join(', ')]] };
  return [{ name: mine ? 'My board' : 'Big Board', freeze: 2 + (mine ? 1 : 0), cols: C.map(([c]) => c), rows: list.map(p => C.map(([, v]) => v(p) ?? null)) }, about];
}
