import test from 'node:test';
import assert from 'node:assert/strict';
import { record, search, applyFilters, sortRows, totals, seasonsOf, result, weekLabel, lowGood, near, oneOff } from '../app/js/tracker.js';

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
test('search: spaced initials and one-letter slips', () => {
  const cj = record([20, 'C.J. Stroud', 'QB', 1, null, [2022], [], [], 900, 90, 2023, null], teams);
  assert.deepEqual(search([cj], { q: 'c j stroud' }).map(p => p.id), [20]);
  assert.deepEqual(near([cj, ...index], 'cj strod').map(p => p.id), [20]);
  assert.deepEqual(near([cj, ...index], 'cj').map(p => p.id), []);
  assert.ok(oneOff('smth', 'smith') && oneOff('smiht', 'smith') && oneOff('smitt', 'smith') && !oneOff('smart', 'smith'));
});
test('totals add counting stats only', () => {
  const cols = [['grade', '', '', 1], ['yds', '', '', 0], ['long', '', '', 0], ['td', '', '', 0]];
  assert.deepEqual(totals([[80, 100, 40, null], [70, 50, 60, null]], cols), [null, 150, 60, null]);
});
test('totals work out career rates from the sums', () => {
  const cols = ['att', 'cmp', 'yds', 'td', 'int', 'ypa', 'cmp_pct', 'rtg', 'grade'].map((k, i) => [k, '', '', i < 5 ? 0 : 1]);
  const [, , , , , ypa, pct, rtg, grade] = totals([[10, 5, 100, 1, 0, 10, 50, 0, 80], [30, 20, 200, 1, 1, 6.7, 66.7, 0, 70]], cols, 'pass');
  assert.equal(ypa, 7.5); assert.equal(pct, 62.5); assert.equal(rtg.toFixed(1), '91.7'); assert.equal(grade, null);
  assert.equal(totals([[0, 0, 0, 0, 0, null, null, null, null]], cols, 'pass')[5], null);
});
test('the first click on a column shows the best players first', () => {
  assert.ok(lowGood('pass', 'int') && !lowGood('def', 'int') && lowGood('def', 'rtg') && !lowGood('pass', 'rtg') && lowGood('block', 'sk') && !lowGood('def', 'sk'));
});
test('labels', () => {
  assert.equal(result(21, 14), 'W 21-14'); assert.equal(result(0, 3), 'L 0-3'); assert.equal(result(null, 3), '');
  assert.equal(weekLabel('nfl', 32), 'Super Bowl'); assert.equal(weekLabel('fbs', 5), 'Week 5');
});
