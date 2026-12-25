// Tests for the numbers next to those of drafted players (js/tiers.js), on made-up seasons: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { tiers, FEW } from '../app/js/tiers.js';

const wr = (id, season, grade, more = {}) => ({ id, season, lg: 'fbs', pos: 'WR', g: 12, v: { grade, yprr: grade / 40, drop_pct: 100 - grade, tgt: 80, routes: 380, ...more } });
// Ids: 100s went in round 1, 200s in round 2, 300s in round 3, 400s in round 5, 500s not at all, 600s are still in college
const round = r => ({ 1: 1, 2: 2, 3: 3, 4: 5, 5: 0 })[Math.floor(r.id / 100)] ?? null, opts = { group: 'rec', keys: ['grade', 'yprr', 'drop_pct'], went: round };
const many = (first, n, grade, step = 1, season = 2024) => Array.from({ length: n }, (_, i) => wr(first + i, season, grade + i * step));
const me = wr(1, 2026, 80.5), crowd = [me, ...many(100, 10, 76), ...many(200, 4, 70), ...many(300, 6, 74), ...many(400, 9, 60, 2), ...many(500, 20, 50), ...many(600, 9, 95, 0)];

test('every group with its size, its middle and how many he is better than', () => {
  const got = tiers(crowd, me, opts);
  assert.deepEqual(got.groups.map(g => [g.label, g.n]), [['Round 1', 10], ['Rounds 2-3', 10], ['Rounds 4-7', 9], ['Not drafted', 20]]);
  const [grade, yprr, drop] = got.stats;
  assert.deepEqual([grade.key, grade.mine], ['grade', 80.5]);
  assert.deepEqual(grade.of.map(x => x.mid), [80.5, 74.5, 68, 59.5]);
  assert.deepEqual([grade.of[0].low, grade.of[0].high], [78.25, 82.75], 'the middle half');
  assert.deepEqual(grade.of.map(x => x.beat), [50, 100, 100, 100]);
  assert.deepEqual(yprr.of.map(x => x.beat), grade.of.map(x => x.beat));
  assert.deepEqual(drop.of.map(x => x.beat), grade.of.map(x => x.beat), 'a low drop rate is the good one');
  assert.deepEqual(got.groups.map(g => Math.round(g.beat)), [50, 100, 100, 100]);
  assert.deepEqual([got.from, got.to], [2024, 2024]);
});

test('everybody counts once, with his last season in which he played enough, and he never counts himself', () => {
  const rows = [...crowd, wr(1, 2025, 99), wr(100, 2022, 20), wr(101, 2025, 90), wr(102, 2025, 10, { tgt: 5, routes: 30 })], got = tiers(rows, me, opts), first = got.stats[0].of[0];
  assert.equal(got.groups[0].n, 10);
  assert.equal(first.mid, 81.5, '76, 78 to 85 and 90 in place of 77');
  assert.equal(got.to, 2025);
});

test('a small group joins the next one, and with too few drafted players there is nothing to say', () => {
  const label = rows => tiers([me, ...rows], me, opts)?.groups.map(g => `${g.label} ${g.n}`) ?? null, F = FEW;
  assert.deepEqual(label([...many(100, F - 1, 80), ...many(200, F, 70), ...many(400, F, 60)]), [`Rounds 1-3 ${2 * F - 1}`, `Rounds 4-7 ${F}`]);
  assert.deepEqual(label([...many(100, F, 80), ...many(200, 1, 70), ...many(400, F, 60), ...many(500, F, 50)]), [`Round 1 ${F}`, `Rounds 2-7 ${F + 1}`, `Not drafted ${F}`]);
  assert.deepEqual(label([...many(100, F, 80), ...many(200, F, 70), ...many(400, 1, 60)]), [`Round 1 ${F}`, `Rounds 2-7 ${F + 1}`]);
  assert.deepEqual(label([...many(100, 1, 80), ...many(400, F, 60), ...many(500, F - 1, 50)]), [`Drafted ${F + 1}`]);
  assert.equal(label([...many(100, 2, 80), ...many(400, F - 3, 60), ...many(500, 50, 50)]), null);
  assert.equal(label(many(600, 30, 70)), null, 'players who are still in college say nothing yet');
});

test('a stat that a group lacks, or he himself, is left out for all of them', () => {
  const bare = crowd.map(r => (Math.floor(r.id / 100) === 4 ? wr(r.id, r.season, r.v.grade, { yprr: null }) : r));
  assert.deepEqual(tiers(bare, me, opts).stats.map(s => s.key), ['grade', 'drop_pct']);
  const his = wr(1, 2026, 80.5, { drop_pct: null });
  assert.deepEqual(tiers(crowd.map(r => (r === me ? his : r)), his, opts).stats.map(s => s.key), ['grade', 'yprr']);
  assert.equal(tiers(crowd, me, { ...opts, keys: ['ct_pct'] }), null);
});
