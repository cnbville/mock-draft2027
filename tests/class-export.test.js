import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { classFile, simsFile } from '../app/js/class-export.js';
import { simulate } from '../app/js/draft.js';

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
test('class file: the Big Board brings how deep each position is, My Board does not', () => {
  const E = { ...D, class_depth: j('class_depth') }, [board, deep, about] = classFile(E, D.prospects.slice(0, 5)), qb = row(deep, 0);
  assert.deepEqual([board.name, deep.name, about.name, deep.rows.length], ['Big Board', 'Depth', 'About', Object.keys(E.class_depth.counts).length]);
  assert.ok(deep.rows.every(r => r.length === deep.cols.length));
  assert.deepEqual([qb.Position, qb['First 32, fewest'], qb['First 32, most'], qb['First 32, usually']], ['Quarterbacks', 1, 6, 3.4]);
  assert.ok(about.rows.some(r => r[0] === 'Sheet Depth' && r[1]?.length > 12 && r[2]));
  assert.deepEqual(classFile(E, D.prospects.slice(0, 5), [], { tiers: {}, grades: {}, notes: {} }).map(s => s.name), ['My board', 'About']);
});
test('simulations file: players by their average pick, and ten first picks a team at most', () => {
  const data = { prospects: D.prospects, teams: j('teams'), chart: j('value_chart'), model: j('ai_model'), market: j('trade_market') };
  const s = simulate({ ...data, n: 3, seed: 5 }), [players, firsts, about] = simsFile({ ...D, teams: data.teams }, { ...s, day: '2026-12-25', trades: true });
  assert.ok(players.rows.length >= 257 && players.rows.every((r, i, a) => r.length === players.cols.length && (!i || r[5] >= a[i - 1][5])));
  assert.ok(players.rows.reduce((n, r) => n + r[10], 0) / 100 > 256.9);        // 257 players a draft
  assert.equal(new Set(firsts.rows.map(r => r[0])).size, Object.keys(s.firstPick).length);
  assert.ok(about.rows.some(r => r[0] === 'Run on' && r[1] === 'December 25, 2026'));
});
