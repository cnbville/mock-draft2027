import test from 'node:test';
import assert from 'node:assert/strict';
import { axis, middle, standouts, spots, place } from '../app/js/scatter.js';

test('chart: an axis has round numbers and holds every value', () => {
  assert.deepEqual(axis([40, 157], 8), { lo: 40, hi: 160, step: 20, ticks: [40, 60, 80, 100, 120, 140, 160] });
  for (const values of [[40, 157], [0, 3.4], [-1.38, 1.8], [-14, 13.8], [0.301, 0.302], [7, 7], [0, 0], [-3, -3], [12000, 98000], [99.9, 100]]) {
    const { lo, hi, ticks, step } = axis(values);
    assert.ok(lo <= values[0] && hi >= values[1] && hi > lo, `${values}: ${lo} to ${hi}`);
    assert.ok(ticks.length >= 2 && ticks.length <= 12, `${values}: ${ticks.length} ticks`);
    assert.deepEqual([ticks[0], ticks.at(-1)], [lo, hi]);
    assert.ok([1, 2, 5].includes(+(step / 10 ** Math.floor(Math.log10(step) + 1e-9)).toFixed(6)), `step ${step}`);
  }
  assert.ok(axis([0, 3.4]).ticks.every(t => String(t).length <= 3), 'no 0.30000000000000004');
});

test('chart: the middle', () => {
  assert.deepEqual([middle([3, 1, 2]), middle([4, 1, 2, 3]), middle([])], [2, 2.5, null]);
});

test('chart: the names go to whoever is ahead in both stats, the marked ones first', () => {
  const dots = Array.from({ length: 50 }, (_, i) => ({ x: i, y: 50 - i, on: false })), star = { x: 48, y: 60, on: false }, mine = { x: 30, y: 40, on: true }, poor = { x: 1, y: 1, on: true };
  const got = standouts([...dots, star, mine, poor], 3);
  assert.deepEqual(got.slice(0, 2), [mine, star]);
  assert.ok(!standouts([...dots, star, mine, poor], 60).includes(poor), 'nobody behind the middle in both');
  assert.equal(standouts([...dots, star], 1, { lowY: true })[0].y, 1, 'where the small number is the good one');
  assert.deepEqual(standouts([], 5), []);
  assert.deepEqual(standouts([{ x: 1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 1 }], 5), [], 'all the same');
});

test('chart: players with the same numbers share one spot, the marked ones first', () => {
  const [a, b, c, d] = [{ x: 3, y: 1, on: false }, { x: 3, y: 1, on: true }, { x: 1, y: 3, on: false }, { x: 3, y: 1, on: false }], got = spots([a, b, c, d]);
  assert.deepEqual(got.map(s => [s.x, s.y, s.on, s.dots.length]), [[3, 1, true, 3], [1, 3, false, 1]]);
  assert.deepEqual(got[0].dots, [b, a, d]);
});

test('chart: a name covers no other name and stays inside', () => {
  const box = { left: 50, right: 600, top: 30, bottom: 400 }, wanted = [];
  for (let i = 0; i < 200; i++) wanted.push({ x: 50 + (90 + i * 137) % 550, y: 30 + (60 + i * 71) % 370, on: i % 3 === 0, text: 'Somebody With A Name'.slice(0, 6 + i % 14) });
  const got = place(wanted, box), wide = d => d.text.length * (d.on ? 7 : 6.6), boxes = got.map(n => { const w = wide(n.dot), x0 = n.end === 'start' ? n.x : n.end === 'end' ? n.x - w : n.x - w / 2; return [x0, x0 + w, n.y - 11, n.y + 3]; });
  assert.ok(got.length > 20 && got.length < 200);
  assert.equal(got[0].dot, wanted[0], 'the first one asked for is there');
  for (const [i, a] of boxes.entries()) {
    assert.ok(a[0] >= box.left && a[1] <= box.right && a[2] >= box.top && a[3] <= box.bottom);
    for (const b of boxes.slice(i + 1)) assert.ok(a[1] <= b[0] || b[1] <= a[0] || a[3] <= b[2] || b[3] <= a[2], 'two names on top of each other');
  }
});
