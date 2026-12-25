import test from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../app/js/store.js';

const cls = (...ids) => new Map(ids.map(id => [id, { id, name: `Player ${id}` }]));
test('board: a player who leaves the class keeps his place, tier and notes for when he returns', () => {
  store.reset();
  store.setClass(cls(1, 2, 3, 4));
  [1, 2, 3, 4].forEach(store.add);
  store.setTier(2, 'Blue chips'); store.setNote(2, 'Quick feet');
  store.setClass(cls(1, 3, 4));
  assert.deepEqual(store.get().board, [1, 3, 4]);
  assert.deepEqual(store.get().away, [{ id: 2, at: 1, name: 'Player 2' }]);
  store.move(4, 0);                       // ranks count the players on screen only
  assert.deepEqual(store.get().board, [4, 1, 3]);
  store.setClass(cls(1, 2, 3, 4));
  assert.deepEqual(store.get().board, [4, 2, 1, 3]);
  assert.deepEqual([store.get().away, store.get().tiers[2], store.get().notes[2]], [[], 'Blue chips', 'Quick feet']);
});
test('board: an imported board is checked against the class too', () => {
  store.reset();
  store.setClass(cls(1, 2));
  store.importJSON(JSON.stringify({ app: 'mock-draft2027', board: [9, 2, 1] }));
  assert.deepEqual([store.get().board, store.get().away.map(x => x.id)], [[2, 1], [9]]);
});
test('board: a damaged file changes nothing, and says so', () => {
  store.reset();
  store.setClass(cls(1, 2));
  store.importJSON(JSON.stringify({ app: 'mock-draft2027', board: [2, 1], notes: { 1: 'Long arms' } }));
  const before = store.exportJSON().replace(/"saved":[^,]*,/, '');
  for (const text of ['{"app":"mock-draft2027","board":"abc"}', '{"app":"mock-draft2027","board":[1],"tiers":[]}', '{"app":"other","board":[]}', 'null', '[]', 'x']) {
    assert.throws(() => store.importJSON(text));
    assert.equal(store.exportJSON().replace(/"saved":[^,]*,/, ''), before);
  }
  store.importJSON(JSON.stringify({ app: 'mock-draft2027', board: [2, '1', 2, 'x', null] }));     // small slips are repaired
  assert.deepEqual(store.get().board, [2, 1]);
});
test('board: tiers without a name are numbered from the top, named ones stay', () => {
  store.reset();
  store.setClass(cls(1, 2, 3, 4, 5));
  [1, 2, 3, 4, 5].forEach(store.add);
  store.setTier(1, 'Tier 1'); store.setTier(4, 'Tier 1');
  assert.equal(store.get().tiers[4], 'Tier 2');
  store.setTier(3, 'Tier 1');                       // one that starts between two others
  assert.deepEqual([1, 3, 4].map(id => store.get().tiers[id]), ['Tier 1', 'Tier 2', 'Tier 3']);
  store.setTier(3, 'Starters');
  store.move(4, 0);
  assert.deepEqual([4, 1, 3].map(id => store.get().tiers[id]), ['Tier 1', 'Tier 2', 'Starters']);
  store.remove(4);
  assert.deepEqual([1, 3].map(id => store.get().tiers[id]), ['Tier 1', 'Starters']);
});
