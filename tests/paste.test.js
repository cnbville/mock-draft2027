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
test('a pasted ranking: text under the names names others, and they stay out', () => {
  const espn = `1. Jeremiah Smith, WR, Ohio State
Height: 6-3 | Weight: 223 | Class: Junior
Previous ranking: 2
Smith has been the best receiver in the country for three seasons, and Colin Simmons said in October that nobody was harder to chase down in the open field.
2. T.J. Moore, WR, Clemson
Previous ranking: 7
Moore is a smooth route runner who reminds some scouts of a young Ellis Robinson with the ball in his hands after every single catch he makes.
3. Kyngstonn Viliamu-Asa, LB, Notre Dame: quicker than Cameron Cook and most backs he has to cover in the middle of the field
Previous ranking: not ranked`;
  const r = readRanking(espn, P);
  assert.deepEqual(r.players.map(p => p.id - 100), [0, 3, 5]);
  assert.deepEqual(r.missed, []);
  assert.deepEqual(ids('Jeremiah Smith\nHe is better than Colin Simmons and everybody else who plays the game right now\nT.J. Moore\nEllis Robinson'), [0, 3, 9]);
});
test('a pasted ranking: two columns, one cell on each line, short forms next to the names', () => {
  assert.deepEqual(ids('1 Jeremiah Smith WR 3 T.J. Moore WR\n2 Colin Simmons EDGE 4 Cameron Cook RB'), [0, 1, 3, 6]);
  const cells = readRanking('Rank\nPlayer\nSchool\n1\nJeremiah Smith\nWR\nOhio State\n223\n2\nEllis Robinson\nCB\nGeorgia\n190\n3\nAhmad Moten\nDT\nMiami\n', P);
  assert.deepEqual([cells.players.map(p => p.id - 100), cells.missed], [[0, 9, 4], []]);
  const cbs = readRanking('1\nJ. Smith\nJeremiah Smith\nWR • Ohio State • Junior\n2\nT. Green\nTrey\'Dez Green\nTE • LSU • Junior\n3\nC. Cook\nCameron Cook\nRB • West Virginia', P);
  assert.deepEqual([cbs.players.map(p => p.id - 100), cbs.missed], [[0, 2, 6], []]);
  assert.deepEqual(ids('Moten Sr., Ahmad\nViliamu-Asa, Kyngstonn\n"Moore, T.J."'), [4, 5, 3]);
  assert.deepEqual(ids('1,"Smith, Jeremiah",WR\n2,"Robinson IV, Ellis",CB'), [0, 9]);
});
test('a pasted ranking: grades in front of the names are no ranks', () => {
  assert.deepEqual(ids('98 Jeremiah Smith\n97 Colin Simmons\n95 T.J. Moore'), [0, 1, 3]);
});
test('a pasted ranking: several players on a line with position and school all count', () => {
  assert.deepEqual(ids('1. Jeremiah Smith, WR, Ohio State   3. T.J. Moore, WR, Clemson\n2. Colin Simmons, EDGE, Texas   4. Cameron Cook, RB, West Virginia'), [0, 1, 3, 6]);
  assert.deepEqual(ids('My top four right now: Jeremiah Smith (WR, Ohio State), Colin Simmons (EDGE, Texas), T.J. Moore (WR, Clemson), Cameron Cook (RB, West Virginia)'), [0, 1, 3, 6]);
  const tiers = readRanking('Tier 1: Jeremiah Smith (WR, Ohio State), Colin Simmons (EDGE, Texas), T.J. Moore (WR, Clemson)\nTier 2: Cameron Cook (RB, West Virginia), Ellis Robinson (CB, Georgia)', P);
  assert.deepEqual([tiers.players.map(p => p.id - 100), tiers.tiers], [[0, 1, 3, 6, 9], { 100: 'Tier 1', 106: 'Tier 2' }]);
});
