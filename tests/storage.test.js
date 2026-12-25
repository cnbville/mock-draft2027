import test from 'node:test';
import assert from 'node:assert/strict';

// What the app finds when it opens: the page's own storage, and the copy of the board that Player Tracker keeps on disk.
const file = (board, note) => JSON.stringify({ board, notes: { [board[0]]: note } });
let saved = null;
globalThis.localStorage = { getItem: () => { if (saved instanceof Error) throw saved; return saved; }, setItem() {} };
globalThis.window = { __TRACKER__: { board: file([1, 2], 'on disk') }, webkit: { messageHandlers: { tracker: { postMessage: async () => {} } } } };
let n = 0;
const opened = async text => { saved = text; return (await import(`../app/js/store.js?${n++}`)).store.get(); };

test('board: the copy on disk is there when the page\'s own storage is empty, damaged or blocked', async () => {
  for (const text of [null, file([3], 'newer').slice(0, 20), new Error('blocked')]) {
    const d = await opened(text);
    assert.deepEqual([d.board, d.notes], [[1, 2], { 1: 'on disk' }], String(text));
  }
  const d = await opened(file([3], 'newer'));
  assert.deepEqual([d.board, d.notes], [[3], { 3: 'newer' }], 'the page\'s own storage is the newest one');
});
