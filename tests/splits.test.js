import test from 'node:test';
import assert from 'node:assert/strict';
import { against, strongTest, strongWords } from '../app/js/splits.js';

const team = (name, confs, star = 0) => ({ name, confs, star });
const T = { meta: {
  teams: { nfl: {}, ncaa: {
    1: team('Ohio State', [[2014, 'Big Ten', 2]]), 2: team('Ohio', [[2014, 'MAC', 1]]), 3: team('Oregon State', [[2014, 'Pac-12', 2], [2024, 'Pac-12', 1]]),
    4: team('Montana', [[2014, 'Big Sky', 0]]), 5: team('American', [[2014, '', 0]], 1),
  } },
  groups: {
    rec: { cols: [['grade', 'Route', '', 1], ['routes', '', '', 0], ['tgt', '', '', 0], ['rec', '', '', 0], ['yds', '', '', 0], ['yprr', '', '', 2], ['adot', '', '', 1], ['slot_pct', '', '', 1]], game: ['grade', 'routes', 'tgt', 'rec', 'yds', 'yprr', 'adot'] },
    rush: { cols: [['grade', '', '', 1], ['att', '', '', 0], ['yds', '', '', 0], ['ypa', '', '', 1], ['long', '', '', 0]], game: ['grade', 'att', 'yds', 'ypa', 'long'] },
    st: { cols: [['grade', '', '', 1]], game: [] },
  },
} };
const rec = (opp, line, team = 9) => [1, team, opp, 1, '2026-09-05', 20, 10, { rec: line }];
const season = (lg, year, w, more = {}) => ({ lg, season: year, line: { w, ...more } });

test('power conference opponents apart: sums, rates from the sums, averages by his plays', () => {
  const got = against(T, [season('fbs', 2026, [
    rec(1, [80, 40, 10, 6, 90, 2.25, 12]), rec(1, [60, 10, 2, 1, 4, 0.4, 3]),
    rec(2, [90, 20, 5, 5, 100, 5, 20]), rec(3, [70, 20, 5, 2, 20, 1, 8]),
  ])], 'rec');
  assert.deepEqual(got.cols.map(c => c[0]), ['grade', 'routes', 'tgt', 'rec', 'yds', 'yprr', 'adot']);
  assert.equal(got.strong.games, 2);
  assert.deepEqual(got.strong.v, [76, 50, 12, 7, 94, 1.88, 10.5]);      // (80 x 40 + 60 x 10) / 50, and 94 yards on 50 routes
  assert.deepEqual([got.rest.games, got.rest.v], [2, [80, 40, 10, 7, 120, 3, 14]], 'Oregon State is no power team any more');
  assert.equal(got.unknown, 0);
});

test('the conference of that season counts, and several seasons add up', () => {
  const strong = strongTest(T, 'fbs');
  assert.deepEqual([strong(3, 2023), strong(3, 2024), strong(4, 2024), strong(77, 2024)], [true, false, false, null]);
  const got = against(T, [season('fbs', 2024, [rec(3, [70, 10, 1, 1, 10, 1, 5])]), season('fbs', 2023, [rec(3, [50, 30, 3, 1, 6, 0.2, 5])])], 'rec');
  assert.deepEqual([got.strong.games, got.strong.v[4], got.rest.games, got.rest.v[4]], [1, 6, 1, 10]);
});

test('for an FCS player the strong opponents are the FBS teams', () => {
  assert.equal(strongWords('fcs'), 'FBS teams');
  const got = against(T, [season('fcs', 2026, [rec(2, [55, 10, 2, 1, 5, 0.5, 9]), rec(4, [75, 10, 2, 2, 30, 3, 9])])], 'rec');
  assert.deepEqual([got.strong.v[0], got.rest.v[0]], [55, 75]);
});

test('unknown opponents, all-star games, other stats and the NFL', () => {
  const w = [rec(null, [70, 10, 1, 1, 10, 1, 5]), rec(77, [70, 10, 1, 1, 10, 1, 5]), rec(5, [70, 10, 1, 1, 10, 1, 5]), rec(5, [99, 10, 1, 1, 10, 1, 5], 5), rec(1, [70, 10, 1, 1, 10, 1, 5])];
  const got = against(T, [season('fbs', 2026, w)], 'rec');
  assert.deepEqual([got.unknown, got.strong.games, got.rest.games], [3, 1, 0], 'his own all-star game is not even counted as unknown');
  assert.deepEqual(got.rest.v, [null, null, null, null, null, null, null]);
  assert.equal(against(T, [season('fbs', 2026, w)], 'rush'), null);
  assert.equal(against(T, [season('fbs', 2026, w)], 'st'), null);
  assert.equal(against(T, [season('fbs', 2026, w, { only: 1 })], 'rec'), null);
  assert.equal(against(T, [season('nfl', 2026, w)], 'rec'), null);
  assert.equal(against(T, [season('fbs', 2026, undefined)], 'rec'), null);
});

test('a game without a grade or without plays does not pull the average, and the longest run stays the longest', () => {
  const run = (opp, line) => [1, 9, opp, 1, '', 1, 0, { rush: line }];
  const got = against(T, [season('fbs', 2026, [run(1, [null, 5, 20, 4, 9]), run(1, [80, 10, 40, 4, 33]), run(1, [20, 0, 0, null, null])])], 'rush');
  assert.deepEqual(got.strong.v, [80, 15, 60, 4, 33]);
});
