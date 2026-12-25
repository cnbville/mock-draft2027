import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join, show, event, TESTS } from '../app/js/combine.js';

const data = JSON.parse(fs.readFileSync(new URL('../app/data/combine.json', import.meta.url), 'utf8'));
const line = o => [o.year ?? 2024, o.id ?? 0, o.name, o.pos ?? 'WR', o.group ?? 'WR', o.college ?? 'Texas', o.round ?? 0, o.no ?? 0, o.team ?? '', o.height ?? 72, o.weight ?? 200, o.forty ?? null, o.vertical ?? null, o.broad_jump ?? null, o.bench ?? null, o.cone ?? null, o.shuttle ?? null];
const made = rows => ({ read: '2026-12-25', tests: data.tests, groups: data.groups, rows: rows.map(line) });

test('combine: a fast time is a high percentile, and the score needs three tests', () => {
  const C = join(made([{ name: 'Fast', forty: 4.28, vertical: 41, broad_jump: 131 }, { name: 'Slow', forty: 4.78, vertical: 29, broad_jump: 110 }, { name: 'One Test', bench: 30 }]), []);
  const [fast, slow, one] = C.rows;
  assert.ok(fast.pct.forty > 95 && slow.pct.forty < 5 && fast.pct.vertical > 90, JSON.stringify([fast.pct, slow.pct]));
  assert.ok(fast.score > 7 && slow.score < 3.5, `${fast.score} ${slow.score}`);
  assert.equal(one.score, null);
  assert.equal(one.pct.forty, undefined);
});

test('combine: joined by PFF id, else by name and year, never to two players', () => {
  const p = (id, name, o = {}) => ({ id, name, pos: 'WR', pro: [], fbs: [2023], fcs: [], schools: [], draft: null, ...o });
  const index = [p(1, 'Al Pha'), p(2, 'Be Ta Jr.'), p(3, 'Same Name'), p(4, 'Same Name'), p(5, 'Al Pha', { fbs: [2019] }), p(6, 'Late Pro', { fbs: [], pro: [2024], pos: 'TE' }), p(7, 'Far Off', { pos: 'G' }), p(8, 'New Role', { pos: 'CB', schools: ['Texas'] })];
  const C = join(made([{ id: 1, name: 'Somebody Else' }, { name: 'Be Ta' }, { name: 'Same Name' }, { name: 'Late Pro' }, { id: 999, name: 'Not In The Files' }, { name: 'Far Off' }, { name: 'New Role' }]), index), of = id => C.of(index.find(q => q.id === id))?.name ?? null;
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(of), ['Somebody Else', 'Be Ta', null, null, null, 'Late Pro']);
  assert.equal(C.of(index[5]).pos, 'TE');
  assert.deepEqual([7, 8].map(of), [null, 'New Role'], 'a guard is no receiver, unless the school fits too');
  assert.equal(C.rows[4].id, 0, 'an id nobody has in the files makes no link');
});

test('combine: how the numbers are written', () => {
  assert.deepEqual([show('height', 75), show('broad_jump', 124), show('forty', 4.4), show('vertical', 36.5), show('bench', 20), show('weight', 215), show('cone', null)], ["6'3\"", "10'4\"", '4.40', '36.5"', '20', '215', null]);
  assert.deepEqual([event(2023), event(2021)], ['Combine 2023', 'Pro day 2021']);
});

test('combine: the built-in file', () => {
  const C = join(data, []), of = (name, year) => data.rows.find(r => r[2] === name && r[0] === year), keys = TESTS.map(t => t[0]);
  assert.deepEqual([...data.tests].sort(), [...keys].sort());
  // The record of 2024, published: https://www.nfl.com/news/texas-wr-xavier-worthy-sets-nfl-scouting-combine-record-with-4-21-second-40-yard-dash
  assert.deepEqual(of('Xavier Worthy', 2024).slice(6, 14), [1, 28, 'KC', 71, 165, 4.21, 41, 131]);
  assert.deepEqual(of('Myles Garrett', 2017).slice(3, 9), ['ED', 'EDGE', 'Texas A&M', 1, 1, 'CLE']);
  // Two men of one name, told apart by their ids; and two rows the source has wrong
  assert.deepEqual([[2023, 'Tennessee'], [2023, 'Alabama']].map(([y, c]) => data.rows.find(r => r[0] === y && r[2] === 'Byron Young' && r[5] === c).slice(6, 9)), [[3, 77, 'LA'], [3, 70, 'LV']]);
  assert.deepEqual([of('Craig Davis', 2007)[5], of('Craig Davis', 2007)[7], data.rows.filter(r => r[0] === 2021 && /ante smith/i.test(r[2])).length], ['LSU', 30, 1]);
  assert.equal(new Set(data.rows.map(r => r[1]).filter(Boolean)).size, data.rows.filter(r => r[1]).length, 'one combine per player');
  assert.equal(C.years.at(0), 2026);
  const range = { height: [60, 84], weight: [140, 400], forty: [4, 6.5], vertical: [15, 50], broad_jump: [60, 150], bench: [1, 55], cone: [6, 9.5], shuttle: [3.5, 6] };
  for (const r of C.rows) for (const k of keys) if (r.v[k] != null) assert.ok(r.v[k] >= range[k][0] && r.v[k] <= range[k][1], `${r.name} ${k} ${r.v[k]}`);
  // Every group's scores center near 5
  for (const g of ['QB', 'RB', 'WR', 'TE', 'OT', 'IOL', 'EDGE', 'DT', 'LB', 'CB', 'S']) {
    const s = C.rows.filter(r => r.group === g && r.score != null).map(r => r.score), mean = s.reduce((a, b) => a + b, 0) / s.length;
    assert.ok(s.length > 100 && Math.abs(mean - 5) < 0.6, `${g} ${s.length} ${mean}`);
  }
});
