import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { together, isAverage, CAREER_START } from '../app/js/careers.js';
import { START, GAME_START } from '../app/js/tracker.js';
import { find } from '../app/js/ui/glossary.js';

const cols = [['grade', 'Pass', 'PFF passing grade', 1], ['db', 'DB', 'Dropbacks', 0], ['cmp', 'Cmp', 'Completions', 0], ['att', 'Att', 'Attempts', 0], ['cmp_pct', 'Cmp%', 'Completion percentage', 1],
  ['yds', 'Yds', 'Passing yards', 0], ['ypa', 'YPA', 'Yards per attempt', 1], ['adot', 'aDOT', 'Average depth of target', 1], ['deep_grade', 'Deep', 'Deep grade', 1], ['deep_att', 'Deep att', 'Deep attempts', 0]];
const row = (id, season, team, v, o = {}) => ({ id, team, pos: 'QB', g: 10, season, lg: 'fbs', v: { grade: 70, db: 100, cmp: 60, att: 90, cmp_pct: 66.7, yds: 900, ypa: 10, adot: 9, deep_grade: 80, deep_att: 10, ...v }, ...o });

test('a career: counts added up, rates from the sums, grades by how much he played', () => {
  const [one] = together([row(1, 2024, 7, { grade: 60, db: 100, cmp: 50, att: 100, yds: 500, adot: 6, deep_grade: 50, deep_att: 0 }), row(1, 2026, 9, { grade: 90, db: 300, cmp: 210, att: 300, yds: 2700, adot: 10, deep_grade: 70, deep_att: 30 }, { g: 12, pos: 'WR' })], 'pass', cols);
  assert.deepEqual([one.id, one.team, one.pos, one.first, one.season, one.g, one.seasons.map(s => s.season)], [1, 9, 'WR', 2024, 2026, 22, [2026, 2024]]);
  assert.deepEqual([one.v.db, one.v.cmp, one.v.att, one.v.yds, one.v.deep_att], [400, 260, 400, 3200, 30]);
  assert.equal(one.v.cmp_pct, 65);
  assert.equal(one.v.ypa, 8);
  assert.equal(one.v.grade, (60 * 100 + 90 * 300) / 400);
  assert.equal(one.v.adot, (6 * 100 + 10 * 300) / 400);
  assert.equal(one.v.deep_grade, 70, 'a season without a deep throw does not count for the deep grade');
});

test('a career of one season is that season, and a missing number stays missing', () => {
  const only = row(2, 2025, 3, { adot: null }), [one, two] = together([only, row(3, 2024, 4, { grade: null, deep_att: null }), row(3, 2025, 4, { grade: 75, deep_att: null })], 'pass', cols);
  assert.equal(one.v, only.v);
  assert.equal(two.v.grade, 75);
  assert.equal(two.v.deep_grade, null);
  assert.equal(two.v.deep_att, null);
});

test('a punt returner without a kick return and a long snapper have a career grade too', () => {
  const ret = [['grade', 'Ret', 'Return grade', 1], ['kr', 'KR', 'Kick returns', 0], ['pr', 'PR', 'Punt returns', 0]], st = [['grade', 'ST', 'Grade', 1], ['kc', 'KC', 'Kick coverage', 0], ['pc', 'PC', 'Punt coverage', 0], ['kr', 'KR', 'Kick return', 0], ['pr', 'PR', 'Punt return', 0]];
  const two = (g, cols, a, b) => together([{ id: 1, season: 2025, lg: 'fbs', team: 1, pos: 'WR', g: 9, v: a }, { id: 1, season: 2026, lg: 'fbs', team: 1, pos: 'WR', g: 9, v: b }], g, cols)[0].v.grade;
  assert.equal(two('ret', ret, { grade: 60, kr: 0, pr: 10 }, { grade: 80, kr: null, pr: 30 }), 75);
  assert.equal(two('st', st, { grade: 70, kc: 0, pc: 50, kr: 0, pr: 0 }, { grade: 90, kc: 0, pc: 50, kr: 0, pr: 0 }), 80);
});

test('which numbers are an average', () => {
  assert.deepEqual(cols.filter(c => isAverage('pass', c, cols)).map(c => c[0]), ['grade', 'adot', 'deep_grade']);
});

test('every stat group has a start for careers, above the one for a season', () => {
  assert.deepEqual(Object.keys(CAREER_START).sort(), Object.keys(START).sort());
  for (const [g, { min, sort }] of Object.entries(CAREER_START)) {
    assert.equal(min[0], START[g].min[0], g);
    assert.ok(min[1] > START[g].min[1], g);
    assert.ok(find(`${g}.${sort}`), `${g}.${sort}`);
  }
  assert.ok(Object.keys(GAME_START).every(g => CAREER_START[g]));
  assert.ok(find('careers')?.text);
  // The stat groups of the reader: the start uses columns that exist
  const py = readFileSync(new URL('../tracker/history.py', import.meta.url), 'utf8');
  for (const { min, sort } of Object.values(CAREER_START)) for (const k of [min[0], sort]) assert.ok(py.includes(`('${k}',`), k);
});
