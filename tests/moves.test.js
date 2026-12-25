import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { moveOf, moveText, spanText, sinceText, movers } from '../app/js/moves.js';

const load = f => JSON.parse(readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
const D = {
  prospects: [1, 2, 3, 4, 5, 6].map(id => ({ id, board_rank: id })),
  board_moves: {
    sources: [{ label: 'Big Consensus', short: 'Big', weight: 3, from: '2026-12-01', to: '2027-01-20', was: 300, now: 300 }, { label: 'One Man', short: 'Man', weight: 1, from: '2026-10-14', to: '2027-01-15', was: 127, now: 63 }],
    players: { 1: [[80, 40], [80, 40]], 2: [[10, 10], [64, 4]], 3: [null, [null, 32]], 4: [[20, 30], [16, null]], 5: [[7, 7], null] },
  },
};
const move = id => moveOf(D, D.prospects[id - 1]);

test('a move counts how often the rank halved, so the top of a board weighs more', () => {
  assert.equal(move(1).up, 1);
  assert.deepEqual([move(1).was, move(1).now, spanText(move(1))], [80, 40, '80 to 40']);
  assert.equal(move(5).up, 0, 'the same place');
  assert.equal(move(6), null, 'on no list');
});
test('sources count by their weight in the consensus', () => {
  assert.equal(move(2).up, 1, 'four halvings on the one with a weight of 1, none on the one with 3');
  assert.deepEqual([move(2).was, move(2).now], [16, 8]);
});
test('off a list is the place behind its end, and says so', () => {
  const up = move(3), down = move(4);
  assert.deepEqual([up.up, spanText(up), moveText(up)], [2, '128+ to 32', 'Man new at 32']);
  assert.ok(down.up < 0);
  assert.deepEqual([down.more, moveText(down)], [{ was: false, now: true }, 'Big 20 to 30, Man 16, now off']);
});
test('who rose the most comes first, and nobody who fell', () => {
  assert.deepEqual(movers(D, 9).map(([p]) => p.id), [3, 1, 2]);
  assert.deepEqual(movers(D, 1).map(([p]) => p.id), [3]);
  assert.equal(sinceText(D), 'October');
});
test('without older lists there is nothing to say', () => {
  const bare = { prospects: D.prospects };
  assert.deepEqual([moveOf(bare, { id: 1 }), movers(bare, 5), sinceText(bare)], [null, [], '']);
  assert.equal(moveOf({ ...bare, board_moves: { sources: [], players: {} } }, { id: 1 }), null);
});
test('the built file: two dates of one source at least four weeks apart, ranks within its lists, and players of the class', () => {
  const M = load('board_moves'), P = load('prospects'), ids = new Set(P.map(p => String(p.id))), boards = load('meta').boards;
  assert.ok(M.sources.length);
  for (const s of M.sources) {
    assert.ok(Date.parse(s.to) - Date.parse(s.from) >= 28 * 864e5, s.label);
    const b = boards.find(x => x.label === s.label);
    if (b) assert.equal(s.to, b.date, 'the newest list is the one in the consensus');
  }
  for (const [id, two] of Object.entries(M.players)) {
    assert.ok(ids.has(id), id);
    assert.ok(two.length === M.sources.length && two.some(Boolean), id);
    two.forEach((x, i) => { if (x) assert.ok((x[0] == null || (x[0] >= 1 && x[0] <= M.sources[i].was)) && (x[1] == null || (x[1] >= 1 && x[1] <= M.sources[i].now)) && (x[0] ?? x[1]) != null, id); });
  }
  const p = P.find(x => x.board_ranks[M.sources[0].label] && M.players[x.id]);
  assert.equal(M.players[p.id][0][1], p.board_ranks[M.sources[0].label], 'the newer rank is the one on his page');
});
