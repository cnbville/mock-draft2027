import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, format, pickLine, perGame, standing, ranker, sample, best, ever, isRole, isCount, unmarked } from '../app/js/compare.js';

// Made-up players. Columns as in meta.json: [key, short, name, decimals]
const cols = [['grade', '', '', 1], ['tgt', '', '', 0], ['yds', '', '', 0], ['drop', '', '', 0], ['yprr', '', '', 2], ['drop_pct', '', '', 1]];
const s = (lg, season, v, extra = {}) => ({ lg, season, line: { t: [season], pos: 'WR', g: 10, s: v ? { rec: v } : {}, ...extra } });
const seasons = [s('nfl', 2025, [70, 80, 700, 5, 1.5]), s('nfl', 2024, [60, 40, 300, 2, 1.1]), s('fbs', 2023, [90, 100, 1200, 3, 3]), s('fbs', 2022, null), s('fcs', 2021, [75, 50, 500, 1, 2])];

test('address: picks survive the round trip, bad and repeated ones are dropped, four at most', () => {
  assert.deepEqual(parse('12.fbs2025,7,9.lc,8.college'), [{ id: 12, s: 'fbs2025' }, { id: 7, s: '' }, { id: 9, s: 'lc' }, { id: 8, s: 'college' }]);
  assert.equal(format(parse('12.fbs2025,7,9.lc')), '12.fbs2025,7,9.lc');
  assert.deepEqual(parse('x,7,7,7.fbs2024,1.xyz').map(p => p.id), [7, 7]);
  assert.equal(parse('1,2,3,4,5').length, 4);
  assert.deepEqual(parse(undefined), []);
});
test('a pick finds the right season or adds up a career', () => {
  const at = k => pickLine(seasons, k, 'rec', cols);
  assert.deepEqual([at('').season, at('lc').season, at('fcs2021').season], [2025, 2023, 2021]);
  assert.equal(at('fbs2022').v, null);          // he played, but has none of these stats
  assert.equal(at('fbs2019'), null);
  const c = at('college');
  assert.deepEqual([c.years, c.g, c.v[1], c.v[2]], [3, 20, 150, 1700]);
  assert.equal(c.v[0], null);                   // grades have no honest total
  assert.equal(pickLine(seasons.slice(2), 'nfl', 'rec', cols), null);
});
test('an all-star game is never his latest season', () => {
  assert.equal(pickLine([s('fbs', 2026, [50, 1, 1, 0, 1], { only: 1 }), ...seasons], '', 'rec', cols).season, 2025);
});
test('per game divides the counting stats only', () => {
  assert.deepEqual(perGame([90, 100, 1200, 3, 3], 10, cols), [90, 10, 120, 0.3, 3]);
  assert.ok(!isCount(['long', '', '', 0]) && !isCount(['cmp_pct', '', '', 0]) && isCount(cols[2]));
});
const row = (id, yds, drop, tgt = 60, pos = 'WR') => ({ id, pos, g: 10, v: { grade: yds / 10, tgt, yds, drop, yprr: yds / 500, drop_pct: drop / 2 } });
const rows = [...Array.from({ length: 40 }, (_, i) => row(i, 500 + i * 10, i)), row(90, 5000, 0, 8), row(91, 9000, 0, 90, 'TE')];

test('percentiles: his position, real samples only, and low is good for the drop rate', () => {
  const st = standing(rows, { id: 39, pos: 'WR', g: 10, v: [89, 60, 890, 39, 1.78, 19.5] }, 'rec', cols);
  assert.deepEqual([st.n, st.key, st.min], [40, 'tgt', 18]);      // a fifth of the busiest, below the usual 40
  assert.equal(st.pct.yds, 99); assert.equal(st.pct.drop_pct, 1); assert.equal(st.pct.tgt, undefined);
  assert.equal(st.pct.drop, undefined);                            // many drops can just mean many targets
  const mid = standing(rows, { id: 500, pos: 'WR', g: 5, v: [null, 60, 350, 20, 1.4] }, 'rec', cols, true);
  assert.equal(mid.pct.yds, 51); assert.equal(mid.pct.grade, undefined);   // 70 a game, half of them have less
  assert.equal(standing(rows, { id: 1, pos: 'TE', g: 10, v: [1, 1, 1, 1, 1] }, 'rec', cols), null);
  assert.equal(sample([{ v: { tgt: 400 } }], 'rec').min, 40);
});
test('since the first season: everybody next to the busiest of his own year, low is good for the drop rate, ties count as one place', () => {
  const at = (season, n, k) => Array.from({ length: n }, (_, i) => ({ ...row(season * 100 + i, 500 + i * 10 + k, i % 20 + k), season }));
  const me = { ...row(7, 1200, 0), season: 2026 }, all = [...at(2024, 40, 0), ...at(2025, 40, 1), ...at(2026, 40, 2), { ...row(8, 4000, 1, 8), season: 2025 }, { ...row(9, 9000, 0, 90, 'TE'), season: 2025 }, me];
  const got = ever(all, me, 'rec', cols), of = k => got.list.find(x => x.c[0] === k);
  assert.deepEqual([got.n, got.from, got.to], [121, 2024, 2026]);      // not the one with 8 targets, not the tight end
  assert.deepEqual([of('yds').rank, of('yds').n, of('yds').tied], [1, 121, 0]);
  assert.deepEqual([of('drop_pct').rank, of('drop_pct').tied], [1, 2]);
  assert.equal(of('tgt'), undefined);                                  // says how much he was used, not how well he played
  assert.ok(got.list.every((x, i) => !i || got.list[i - 1].rank / got.list[i - 1].n <= x.rank / x.n));
  assert.equal(ever(all, { ...me }, 'rec', cols), null);               // too few plays, or not one of them
  assert.equal(ever(all.filter(r => r.season === 2026), me, 'rec', cols), null);
});
test('percentiles for a whole table are the same as one by one', () => {
  // Two seasons, two positions, ties, missing numbers, players below the sample, and one group too small to rank
  let seed = 7; const rnd = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const many = Array.from({ length: 400 }, (_, i) => ({ id: i, lg: i % 3 ? 'fbs' : 'fcs', season: 2025 + (i >> 1) % 2, pos: i < 12 ? 'FB' : i % 5 ? 'WR' : 'TE', g: 1 + rnd(12),
    v: { grade: rnd(9) ? 40 + rnd(500) / 10 : null, tgt: rnd(120), yds: rnd(1300), drop: rnd(9), yprr: rnd(40) / 10, drop_pct: rnd(3) ? rnd(200) / 10 : null } }));
  for (const per of [false, true]) {
    const of = ranker(many, 'rec', cols, per);
    let seen = 0, few = 0;
    for (const r of many) {
      const st = standing(many.filter(x => x.lg === r.lg && x.season === r.season), { id: r.id, pos: r.pos, g: r.g, v: cols.map(c => r.v[c[0]]) }, 'rec', cols, per), got = of(r);
      assert.equal(got == null, st == null);
      if (!got) continue;
      assert.deepEqual([got.n, got.key, got.min], [st.n, st.key, st.min]);
      assert.deepEqual(Object.fromEntries(cols.map(c => [c[0], got.of(c)]).filter(([, v]) => v != null)), st.pct);
      assert.equal(got.few, r.v.tgt < got.min);
      seen++; few += got.few;
    }
    assert.ok(seen > 300 && few > 20);
  }
});
test('best: high or low by stat, no role stats, and no rate from a small sample', () => {
  assert.deepEqual(best([700, 1200, null], 'rec', cols[2]), [1]);
  assert.deepEqual(best([5, 3, 3], 'rec', cols[5]), [1, 2]);
  assert.deepEqual(best([5, 3, 3], 'rec', cols[3]), []);
  assert.ok(unmarked('block', ['sk', '', '', 0]) && !unmarked('def', ['sk', '', '', 0]) && !unmarked('block', ['pbe', '', '', 1]));
  assert.deepEqual(best([80, 100], 'rec', cols[1]), []);
  assert.deepEqual(best([3.9, 1.5], 'rec', cols[4], [false, true]), [1]);
  assert.deepEqual(best([1.5, 1.5], 'rec', cols[4]), []);
  assert.deepEqual(best([1.5, null], 'rec', cols[4]), []);
});
test('role stats and low-is-good stats name real columns', () => {
  const src = readFileSync(new URL('../tracker/history.py', import.meta.url), 'utf8'), of = {};
  let g = null;
  for (const l of src.split('GROUPS = {')[1].split('\n}')[0].split('\n')) {
    g = l.match(/^ {4}'(\w+)': dict\(/)?.[1] ?? g;
    const k = l.match(/^ {8}\('(\w+)', '[^']*', '[^']*', \d, '\w+'\)/)?.[1];
    if (k) (of[g] ??= new Set()).add(k);
  }
  const text = readFileSync(new URL('../app/js/compare.js', import.meta.url), 'utf8').split('const ROLE = ')[1].split('};')[0];
  for (const [, group, list] of text.matchAll(/(\w+): \[([^\]]*)\]/g)) for (const [, k] of list.matchAll(/'(\w+)'/g)) assert.ok(of[group].has(k) && isRole(group, k), `${group}.${k}`);
});
