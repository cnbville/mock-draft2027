import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../app/js/store.js';

const cls = (...ids) => new Map(ids.map(id => [id, { id, name: `Player ${id}` }]));
test('board: a player who leaves the class keeps his place, tier and notes for when he returns', () => {
  store.reset();
  store.setClass(cls(1, 2, 3, 4));
  [1, 2, 3, 4].forEach(store.add);
  store.setTier(2, 'Tier 2'); store.setNote(2, 'Quick feet');
  store.setClass(cls(1, 3, 4));
  assert.deepEqual(store.get().board, [1, 3, 4]);
  assert.deepEqual(store.get().away, [{ id: 2, at: 1, name: 'Player 2' }]);
  store.move(4, 0);                       // ranks count the players on screen only
  assert.deepEqual(store.get().board, [4, 1, 3]);
  store.setClass(cls(1, 2, 3, 4));
  assert.deepEqual(store.get().board, [4, 2, 1, 3]);
  assert.deepEqual([store.get().away, store.get().tiers[2], store.get().notes[2]], [[], 'Tier 2', 'Quick feet']);
});
test('board: an imported board is checked against the class too', () => {
  store.reset();
  store.setClass(cls(1, 2));
  store.importJSON(JSON.stringify({ app: 'mock-draft2027', board: [9, 2, 1] }));
  assert.deepEqual([store.get().board, store.get().away.map(x => x.id)], [[2, 1], [9]]);
});
