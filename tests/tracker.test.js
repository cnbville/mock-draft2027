import test from 'node:test';
import assert from 'node:assert/strict';
import { record, search, applyFilters, sortRows, totals, seasonsOf, result, weekLabel } from '../app/js/tracker.js';

const teams = { ncaa: { 1: { name: 'Ohio State' }, 2: { name: 'Ohio' }, 3: { name: 'San José State' } }, nfl: { 9: { name: 'Seattle Seahawks' } } };
const index = [
  [10, "Ja'Marr Smith Jr.", 'WR', 1, 9, [2020, 2021], [], [2022, 2023], 900, 80, 2022, 2022],
  [11, 'Will Smith', 'ED', 2, null, [2024], [2022, 2023], [], 500, 61, null, 2025],
  [12, 'José Willis', 'QB', 3, null, [], [2026], [], 100, null, null, null],
  [13, 'Tom Old', 'QB', null, 9, [], [], [2006], 5000, 90, 2000, null],
].map(r => record(r, teams));
const ids = o => search(index, o).map(p => p.id);

test('search: names ignore accents, case and apostrophes, and any word order', () => {
  assert.deepEqual(ids({ q: 'jamarr' }), [10]);
  assert.deepEqual(ids({ q: 'JOSE wil' }), [12]);
  assert.deepEqual(ids({ q: 'smith will' }), [11]);
});
test('search: a school, NFL team or position can narrow a name, but never match without one', () => {
  assert.deepEqual(ids({ q: 'smith ohio state' }), [10]);
  assert.deepEqual(ids({ q: 'smith seattle' }), [10]);
  assert.deepEqual(ids({ q: 'smith edge' }), [11]);
  assert.deepEqual(ids({ q: 'ohio' }), []);
});
test('search: level and season are checked together', () => {
  assert.deepEqual(ids({ level: 'college' }), [10, 11, 12]);
  assert.deepEqual(ids({ level: 'fbs', season: '2022' }), []);
  assert.deepEqual(ids({ level: 'college', season: '2022' }), [11]);
  assert.deepEqual(ids({ level: 'nfl' }), [13, 10]);
  assert.deepEqual(ids({ pos: 'QB', school: 'san jose' }), [12]);
});
test('record: first and last season span every level', () => {
  assert.deepEqual([index[0].first, index[0].last, index[3].first], [2020, 2023, 2006]);
  assert.deepEqual(seasonsOf(index[1]).map(s => `${s.lg}${s.season}`), ['fbs2024', 'fcs2023', 'fcs2022']);
});
test('stat filters: missing stats never pass, blank filters are ignored', () => {
  const rows = [{ id: 1, pos: 'WR', v: { tgt: 50, yprr: 2 } }, { id: 2, pos: 'TE', v: { tgt: 80, yprr: null } }, { id: 3, pos: 'WR', v: { tgt: 0, yprr: 9 } }];
  assert.deepEqual(applyFilters(rows, [{ key: 'tgt', op: 'min', value: '40' }]).map(r => r.id), [1, 2]);
  assert.deepEqual(applyFilters(rows, [{ key: 'yprr', op: 'max', value: 3 }, { key: 'tgt', op: 'min', value: '' }]).map(r => r.id), [1]);
  assert.deepEqual(sortRows(rows, 'yprr', 1).map(r => r.id), [1, 3, 2]);
  assert.deepEqual(sortRows(rows, 'yprr', -1).map(r => r.id), [3, 1, 2]);
});
test('totals add counting stats only', () => {
  const cols = [['grade', '', '', 1], ['yds', '', '', 0], ['long', '', '', 0], ['td', '', '', 0]];
  assert.deepEqual(totals([[80, 100, 40, null], [70, 50, 60, null]], cols), [null, 150, null, null]);
});
test('labels', () => {
  assert.equal(result(21, 14), 'W 21-14'); assert.equal(result(0, 3), 'L 0-3'); assert.equal(result(null, 3), '');
  assert.equal(weekLabel('nfl', 32), 'Super Bowl'); assert.equal(weekLabel('fbs', 5), 'Week 5');
});
