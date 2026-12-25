// A season against the one before it (app/js/changes.js), with made-up players
import test from 'node:test';
import assert from 'node:assert/strict';
import { changes, passing, whenOf } from '../app/js/changes.js';

const cols = [['grade', 'Route', 'PFF receiving grade', 1], ['tgt', 'Tgt', 'Targets', 0], ['yds', 'Yds', 'Receiving yards', 0], ['catch_pct', 'Catch%', 'Catch rate', 0]];
const row = (id, season, g, grade, tgt, yds, catch_pct = 60, o = {}) => ({ id, team: 1, pos: 'WR', g, season, lg: 'fbs', v: { grade, tgt, yds, catch_pct }, ...o });
const rows = [row(1, 2025, 12, 60, 48, 600), row(1, 2026, 10, 82.5, 80, 1000, 70), row(2, 2026, 12, 90, 90, 1200), row(3, 2024, 12, 75, 60, 700), row(3, 2026, 12, 70, 60, 700),
  row(4, 2025, 13, null, 12, 100), row(4, 2026, 13, 66, 70, 800), row(5, 2025, 11, 88, 99, 1300, 60, { lg: 'fcs' }), row(5, 2026, 12, 71, 60, 720, 60, { team: 2 })];
const picks = [{ lg: 'fbs', season: 2026 }], got = changes(rows, picks, cols), of = id => got.find(r => r.id === id);

test('changes: only who played the season before too, however it went in between', () => {
  assert.deepEqual(got.map(r => r.id), [1, 4, 5]);      // 2 is new, 3 missed 2025
  assert.deepEqual([of(1).season, of(1).was.season, of(5).was.lg], [2026, 2025, 'fcs']);
});

test('changes: counting stats per game, rates and grades as they are, nothing out of nothing', () => {
  const { v } = of(1);
  assert.deepEqual([v.grade, v.tgt, v.yds, v.catch_pct], [22.5, 4, 50, 10]);
  assert.equal(of(4).v.grade, null);
});

test('changes: with every season picked, each one is set against its own year before', () => {
  const all = changes(rows, [2024, 2025, 2026].flatMap(season => [{ lg: 'fbs', season }, { lg: 'fcs', season }]), cols);
  assert.deepEqual(all.map(r => `${r.id} ${r.season}`), ['1 2026', '4 2026', '5 2026']);
});

test('changes: a filter looks at the season it is meant for', () => {
  const pass = (...conds) => passing(got, conds, '', cols).map(r => r.id);
  assert.equal(whenOf({ key: 'tgt' }, cols), 'both');
  assert.equal(whenOf({ key: 'grade' }, cols), 'now');
  assert.equal(whenOf({ key: 'catch_pct' }, cols), 'now');
  assert.deepEqual(pass({ key: 'tgt', op: 'min', value: 40 }), [1, 5]);      // 4 had 12 targets in 2025
  assert.deepEqual(pass({ key: 'tgt', op: 'min', value: 40, when: 'now' }), [1, 4, 5]);
  assert.deepEqual(pass({ key: 'grade', op: 'min', value: 80 }), [1]);
  assert.deepEqual(pass({ key: 'grade', op: 'max', value: 65, when: 'was' }), [1]);
  assert.deepEqual(pass({ key: 'yds', op: 'min', value: 45, when: 'change' }), [1, 4]);      // yards a game
  assert.deepEqual(pass({ key: 'grade', op: 'min', value: '' }), [1, 4, 5]);
  assert.deepEqual(passing(got, [], 'CB', cols), []);
});
