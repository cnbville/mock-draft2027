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
test('notes: one note per player, in his notebook and in the tracker', () => {
  store.reset();
  store.setClass(cls(1, 2));
  store.setNote(1, 'Long arms');
  store.setNoteOn(900, 'Not in the class yet');
  store.setLinks({ 1: 501, 2: 502 });                 // the tracker's data arrives after the board
  assert.equal(store.noteOn(501), 'Long arms');
  store.setNoteOn(502, 'Quick feet');                 // written on his history, read in his notebook
  assert.equal(store.get().notes[2], 'Quick feet');
  store.setNote(2, 'Quick feet, thin');
  assert.equal(store.noteOn(502), 'Quick feet, thin');
  assert.deepEqual([...store.noted()].sort(), [501, 502, 900]);
  assert.equal(store.noteCount(), 3);
  store.setNote(1, ' ');
  assert.deepEqual([store.noteOn(501), store.noted().has(501), store.noteCount()], ['', false, 2], 'an empty note is none');
});
test('notes: a note stays with him when he leaves the class, and comes along when he enters it', () => {
  store.reset();
  store.setLinks({ 1: 501, 2: 502 });
  store.setNote(1, 'Long arms'); store.setNoteOn(503, 'Raw, but fast');
  store.setLinks({ 2: 502, 3: 503 });                 // the class changed with an update
  assert.deepEqual([store.noteOn(501), store.get().notes[3], store.noteCount()], ['Long arms', 'Raw, but fast', 2]);
  const file = store.exportJSON();
  store.reset();
  assert.equal(store.noted().size, 0);
  store.importJSON(file);
  assert.deepEqual([store.noteOn(501), store.noteOn(503)], ['Long arms', 'Raw, but fast']);
  store.setNote(3, '');                               // cleared on purpose: the copy does not bring it back
  store.setLinks({ 2: 502, 3: 503 });
  assert.deepEqual([store.noteOn(503), store.get().notes[3]], ['', '']);
  store.setLinks({}); store.reset();
});
test('notes: changed on his history while he is out of the class, the newer text stays', () => {
  for (const first of ['October', '']) {              // also after his notebook was cleared
    store.reset();
    store.setLinks({ 1: 501 });
    store.setNote(1, first);
    store.setLinks({});
    store.setNoteOn(501, 'December');
    assert.equal(store.noteCount(), 1, 'still one note');
    const file = store.exportJSON();
    store.reset(); store.importJSON(file);
    store.setLinks({ 1: 501 });
    assert.deepEqual([store.noteOn(501), store.get().notes[1]], ['December', 'December']);
    store.setLinks({});
    store.setNoteOn(501, '');
    store.setLinks({ 1: 501 });
    assert.deepEqual([store.noteOn(501), store.get().notes[1], store.noteCount()], ['', '', 0], 'cleared there');
  }
  store.setLinks({}); store.reset();
});
test('notes: an update that finds out who he really is moves the note', () => {
  store.reset();
  store.setLinks({ 1: 501, 2: 502 });
  store.setNote(1, 'Long arms');
  store.setLinks({ 1: 777, 2: 502 });
  assert.deepEqual([store.noteOn(777), store.noteOn(501), store.noteCount()], ['Long arms', '', 1]);
  store.importJSON(JSON.stringify({ app: 'mock-draft2027', notes: { 2: 'Quick feet' }, noteOf: { 2: 'x', y: 3 } }));
  assert.deepEqual([store.noteOn(502), store.get().noteOf], ['Quick feet', { 2: 502 }], 'an older or damaged file');
  store.setLinks({}); store.reset();
});
