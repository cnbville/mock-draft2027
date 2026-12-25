// Tests for players like him (js/similar.js), on made-up seasons: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { alike, profile, TUNING } from '../app/js/similar.js';

// A deterministic crowd of receivers. The game changes: everybody gains 0.02 yards per route each year
const rnd = (seed => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; })(7), bell = () => (rnd() + rnd() + rnd() + rnd() - 2) * 1.7;
const wr = (id, season, o = {}) => ({ id, season, lg: 'fbs', pos: 'WR', g: 12, v: { grade: 65 + 8 * (o.z ?? 0) + (o.dg ?? 0), man_grade: 63 + 9 * (o.z ?? 0), zone_grade: 66 + 7 * (o.z ?? 0), yprr: 1.5 + 0.5 * (o.z ?? 0) + 0.02 * (season - 2014),
  yac_rec: 5 + (o.y ?? 0), ypr: 13 + 2 * (o.y ?? 0), ct_pct: 45 + 8 * (o.y ?? 0), drop_pct: 7 - (o.y ?? 0), adot: 11 + 3 * (o.deep ?? 0), slot_pct: 35 + 25 * (o.slot ?? 0), inline_pct: 1, routes: o.routes ?? 380, tgt: o.tgt ?? 80 } });
const crowd = [];
for (let season = 2014; season <= 2025; season++) for (let i = 0; i < 120; i++) crowd.push(wr(season * 1000 + i, season, { z: bell(), y: bell(), deep: bell(), slot: bell(), routes: 300 + 60 * bell() }));

test('the same season in another year is the closest, although the game changed', () => {
  const kind = { z: 1.8, y: 0.7, deep: 1.1, slot: -1.2 }, me = wr(1, 2026, kind), rows = [...crowd, me, ...Array.from({ length: 119 }, (_, i) => wr(5e6 + i, 2026, { z: bell(), y: bell(), deep: bell(), slot: bell() })), wr(77, 2015, kind)];
  const got = alike(rows, me, { group: 'rec' });
  assert.equal(got[0].row.id, 77);
  assert.ok(got[0].match > 95, `match ${got[0].match}`);
  assert.ok(got.every((x, i) => !i || got[i - 1].match >= x.match));
  const middle = got[Math.floor(got.length / 2)].match;
  assert.ok(middle > 25 && middle < 60, `a random player matches ${middle}`);
});

test('one row per player, never himself, only who fits and only who played enough', () => {
  const me = wr(1, 2025, { z: 1 }), rows = [...crowd, me, wr(1, 2024, { z: 1 }), wr(9, 2020, { z: 1 }), wr(9, 2021, { z: 0.9 }), wr(10, 2020, { z: 1, tgt: 6 }), wr(11, 2020, { z: 1 })];
  const got = alike(rows, me, { group: 'rec', fits: r => r.id !== 11 }).map(x => x.row.id);
  assert.equal(got.filter(id => id === 9).length, 1);
  for (const id of [1, 10, 11]) assert.ok(!got.includes(id), `${id}`);
  assert.equal(got[0], 9);
});

test('one odd number does not decide, and size, career season and conference count a little', () => {
  const me = wr(1, 2025, { z: 1 }), odd = wr(2, 2020, { z: 1 }), far = wr(3, 2020, { z: -1 });
  odd.v.drop_pct = 60;                               // a freak number in one stat
  const got = alike([...crowd, me, odd, far], me, { group: 'rec' }), match = id => got.find(x => x.row.id === id).match;
  assert.ok(match(2) > match(3) + 15, `${match(2)} ${match(3)}`);
  const extra = r => ({ stage: r.id === 4 ? 1 : 3, tier: r.id === 6 ? 0 : 2, height: 74, weight: r.id === 5 ? 170 : r.id === 7 ? null : 205 });
  const twins = [4, 5, 6, 7, 8].map(id => wr(id, 2021, { z: 1 })), all = alike([...crowd, me, ...twins], me, { group: 'rec', extra }), m = id => all.find(x => x.row.id === id).match;
  for (const id of [4, 5, 6, 7]) assert.ok(m(8) > m(id) && m(id) > m(8) - 20, `${id}: ${m(id)} of ${m(8)}`);
});

test('every position has a profile, and the blend adds up to one', () => {
  for (const [group, list] of Object.entries({ pass: ['QB'], rush: ['HB'], rec: ['WR', 'TE'], block: ['T', 'G', 'C'], def: ['ED', 'DI', 'LB', 'CB', 'S'], kick: ['K'], punt: ['P'] }))
    for (const pos of list) assert.ok(profile(group, pos)?.show.length === 4, `${group} ${pos}`);
  assert.equal(profile('off', 'WR'), null);
  assert.ok(Math.abs(Object.values(TUNING.blend).reduce((a, b) => a + b, 0) - 1) < 1e-9);
});
