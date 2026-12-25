import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { depthOf, depthText, cellText } from '../app/js/depth.js';

const load = f => JSON.parse(readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
// Six places instead of a hundred. Ten drafts: quarterbacks 2 of the first 4 and 3 of the first 6, safeties the rest, but 2017 had none and 2018 all of them
const years = Array.from({ length: 10 }, (_, i) => 2017 + i), past = (n, m) => years.map(y => (y === 2017 ? [0, 0] : y === 2018 ? [4, 6] : [n, m]));
const class_depth = { first: [4, 6], years, miss: [0.9, 1.2], counts: { QB: past(2, 3), S: past(2, 3) } };
const people = (...list) => list.map(([group, p_declare], i) => ({ id: i + 1, name: `P${i + 1}`, group, p_declare, consensus_rank: i + 1 }));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('who may stay in college counts by his chance, and leaves the rest of his place to those behind him', () => {
  const [qb, s] = depthOf({ class_depth, prospects: people(['QB', 1], ['S', 0.5], ['QB', 1], ['QB', 0.5], ['S', 1], ['S', 1], ['QB', 1], ['K', 1]) });
  assert.deepEqual([qb.group, s.group], ['QB', 'S']);
  near(qb.at[0].now, 2.5); near(s.at[0].now, 1.5);                  // places 1, 0.5, 1, 0.5 and 1 fill the first four
  near(qb.at[1].now, 3.5); near(s.at[1].now, 2.5);                  // the seventh is the last one in: 6 places are full
  assert.deepEqual(qb.best.map(p => p.id), [1, 3, 4, 7]);
});
test('the order is that of the boards, not of the list, and who is on none does not count', () => {
  const list = people(['QB', 1], ['S', 1], ['S', 1], ['S', 1], ['S', 1], ['S', 1]).reverse();
  const [qb, s] = depthOf({ class_depth, prospects: [{ id: 9, group: 'QB', consensus_rank: null, p_declare: 1 }, ...list] });
  assert.deepEqual([qb.at[0].now, s.at[0].now, qb.at[1].now, s.at[1].now], [1, 3, 1, 5]);
  assert.deepEqual(qb.best.map(p => p.id), [1]);
});
test('the ten drafts: average, least, most and when. An arrow only when it is further off than a board is by itself', () => {
  const rows = depthOf({ class_depth, prospects: people(['QB', 1], ['QB', 1], ['QB', 0.8], ['S', 1], ['S', 0.2], ['QB', 1], ['QB', 1]) }), [qb, s] = rows;
  assert.deepEqual([qb.at[0].usual, qb.at[0].least, qb.at[0].most, qb.at[0].leastIn, qb.at[0].mostIn], [2, 0, 4, [2017], [2018]]);
  near(qb.at[0].now, 2.8); assert.equal(qb.at[0].off, 0);           // 0.8 more than usual, a board is off by 0.9
  near(qb.at[1].now, 4.8); assert.equal(qb.at[1].off, 1);
  near(s.at[1].now, 1.2); assert.equal(s.at[1].off, -1);
  assert.equal(depthText(rows), 'Deeper than usual: quarterbacks. Thinner: safeties.');
  assert.equal(cellText('QB', qb.at[1]), '4.8 quarterbacks among the first 6 of the boards now. The last ten drafts had 3.0 on average, from 0 (2017) to 6 (2018).');
  assert.equal(depthText(rows.map(r => ({ ...r, at: r.at.map(x => ({ ...x, off: 0 })) }))), 'About as deep as usual at every position.');
});
test('without the file or a board of that length there is nothing to say', () => {
  assert.equal(depthOf({ prospects: people(['QB', 1]) }), null);
  assert.equal(depthOf({ class_depth, prospects: people(['QB', 1], ['S', 1]) }), null);
});
test('the built file: ten drafts, every pick once, and the first round of real years', () => {
  const C = load('class_depth'), at = (g, y) => C.counts[g][C.years.indexOf(y)];
  assert.deepEqual([C.first, C.years.length, C.miss.length], [[32, 64, 100], 10, 3]);
  C.years.forEach((y, k) => C.first.forEach((n, i) => {
    const all = Object.values(C.counts).reduce((a, c) => a + c[k][i], 0);
    assert.ok(all <= n && all >= n - 2, `${y}: ${all} of ${n}`);    // a kicker or a punter now and then
  }));
  assert.deepEqual([at('QB', 2018)[0], at('QB', 2022)[0], at('QB', 2024)[0], at('RB', 2024)[0], at('TE', 2020)[0]], [5, 1, 6, 0, 0]);
  const rows = depthOf({ class_depth: C, prospects: load('prospects') });
  C.first.forEach((n, i) => { const all = rows.reduce((a, r) => a + r.at[i].now, 0); assert.ok(all <= n + 1e-6 && all > n - 3, `${all} of ${n}`); });
});
