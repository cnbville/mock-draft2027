import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { classFile } from '../app/js/class-export.js';

const j = f => JSON.parse(fs.readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
const D = { prospects: j('prospects'), meta: j('meta') };
const row = (s, i) => Object.fromEntries(s.cols.map((c, k) => [c.label, s.rows[i][k]]));

test('class file: the list as it is shown, with every number explained', () => {
  const list = D.prospects.filter(p => p.group === 'QB').slice(0, 10), [sheet, about] = classFile(D, list, [['Position', 'QB']]);
  assert.deepEqual([sheet.name, sheet.rows.length, sheet.cols[0].label], ['Big Board', 10, 'Player']);
  assert.ok(sheet.rows.every(r => r.length === sheet.cols.length));
  const r = row(sheet, 0), p = list[0];
  assert.deepEqual([r.Player, r.Board, r.Consensus, r['Model rank'], r[D.meta.boards[0].label]], [p.name, p.board_rank, p.consensus_rank, p.model_rank, p.board_ranks[D.meta.boards[0].label]]);
  for (const c of sheet.cols) if (c.type === 0 && !/Height|Weight/.test(c.label)) assert.ok(about.rows.some(x => x[0] === c.label && x[1]?.length > 12), c.label);
  assert.ok(about.rows.some(x => x[0] === 'Position' && x[1] === 'QB'));
});
test('class file: My Board has your order, tiers, grades and notes', () => {
  const [a, b, c] = D.prospects, mine = { tiers: { [b.id]: 'Blue chip' }, grades: { [c.id]: { arm: 7, feet: '8', eyes: '' } }, notes: { [a.id]: ' Smooth. ' } };
  const [sheet] = classFile(D, [c, b, a], [], mine), rows = [0, 1, 2].map(i => row(sheet, i));
  assert.deepEqual(rows.map(r => [r['My rank'], r.Player, r.Tier]), [[1, c.name, null], [2, b.name, 'Blue chip'], [3, a.name, 'Blue chip']]);
  assert.deepEqual([rows[0]['My grade'], rows[2]['My note'], rows[2].Difference], [7.5, 'Smooth.', a.consensus_rank - 3]);
});
