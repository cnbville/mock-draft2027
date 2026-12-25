import test from 'node:test';
import assert from 'node:assert/strict';
import { readRanking } from '../app/js/paste-board.js';

const P = [['Jeremiah Smith', 'WR', 'Ohio State'], ['Colin Simmons', 'EDGE', 'Texas'], ["Trey'Dez Green", 'TE', 'LSU'], ['T.J. Moore', 'WR', 'Clemson'], ['Ahmad Moten Sr.', 'DT', 'Miami'], ['Kyngstonn Viliamu-Asa', 'LB', 'Notre Dame'],
  ['Cameron Cook', 'RB', 'West Virginia'], ['Anthony Smith', 'EDGE', 'Minnesota'], ['Anthony Smith', 'S', 'Utah'], ['Ellis Robinson IV', 'CB', 'Georgia']].map(([name, group, school], i) => ({ id: 100 + i, name, group, school, board_rank: i + 1 }));
const ids = (text, staying) => readRanking(text, P, staying).players.map(p => p.id - 100);

test('a pasted ranking: numbered lines, spreadsheet cells, tables and plain names', () => {
  assert.deepEqual(ids("1. Jeremiah Smith, WR, Ohio State\n2) Colin Simmons - EDGE - Texas\n3 Trey'Dez Green TE LSU"), [0, 1, 2]);
  assert.deepEqual(ids('Rank\tPlayer\tPos\tSchool\n1\tTJ Moore\tWR\tClemson\n2\tAhmad Moten\tDT\tMiami\n'), [3, 4]);
  assert.deepEqual(ids('| # | Player |\n|---|---|\n| 1 | Kyngstonn Viliamu Asa |\n| 2 | Ellis Robinson |'), [5, 9]);
  assert.deepEqual(ids('My top 3: Colin Simmons, Jeremiah Smith, T. J. Moore'), [1, 0, 3]);
  assert.deepEqual(ids('"Smith, Jeremiah"\nnothing here'), [0]);
});
test('a pasted ranking: the ranks decide when every line has one, and nobody comes twice', () => {
  assert.deepEqual(ids('3. Jeremiah Smith\n1. Colin Simmons\n2. T.J. Moore\n'), [1, 3, 0]);
  assert.deepEqual(ids('3. Jeremiah Smith\nColin Simmons\n2. T.J. Moore\nJeremiah Smith'), [0, 1, 3]);
});
test('a pasted ranking: two players of one name are told apart by school or position', () => {
  assert.deepEqual(ids('Anthony Smith, Utah'), [8]);
  assert.deepEqual(ids('Anthony Smith S'), [8]);
  assert.deepEqual(ids('Anthony Smith'), [7]);
});
test('a pasted ranking: slips and short first names are guessed, the rest is said', () => {
  const r = readRanking('Tier 1: blue chips\n1. Jerimiah Smith WR Ohio State\n2. Cam Cook RB\nTier 2\n3. Colin Simons\n4. Arch Manning, QB, Texas\n5. Nobody Known, OT, Yale\n', P, [{ name: 'Arch Manning' }]);
  assert.deepEqual(r.players.map(p => p.id - 100), [0, 6, 1]);
  assert.deepEqual(r.guesses.map(g => g.text), ['Jerimiah Smith WR Ohio State', 'Cam Cook RB', 'Colin Simons']);
  assert.deepEqual(r.missed, [{ text: 'Arch Manning', staying: true }, { text: 'Nobody Known', staying: false }]);
  assert.deepEqual(r.tiers, { 100: 'Tier 1: blue chips', 101: 'Tier 2' });
});
