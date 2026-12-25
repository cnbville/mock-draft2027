import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pricer, assets, partner, weigh, evenUp, alike, sum } from '../app/js/trade-calc.js';
import { teams, model, market, chart, prospects } from './draft-data.js';

const D = { prospects, teams, value_chart: chart, ai_model: model, trade_market: market }, P = pricer(D);
const trades = JSON.parse(fs.readFileSync(new URL('../app/data/past-trades.json', import.meta.url))).trades;
const pick = no => ({ key: `p${no}`, no, slot: no, later: false, v: P.now(no) }), later = slot => ({ key: `f${slot}`, no: null, slot, later: true, v: P.later(slot) });

test('every pick of a draft belongs to one team, next year\'s picks are worth less', () => {
  const all = teams.order.flatMap(t => assets(D, P, t).filter(x => !x.later).map(x => x.no)).sort((a, b) => a - b);
  assert.deepEqual(all, all.map((_, i) => i + 1));
  assert.ok(all.length > 250);
  for (const x of teams.order.flatMap(t => assets(D, P, t)).filter(x => x.later)) for (const k of ['market', 'jimmy', 'career']) assert.ok(x.v[k] <= P.now(x.slot)[k] && x.v[k] > 0);
  assert.deepEqual([P.now(1).jimmy, P.now(33).jimmy, P.later(16).jimmy], [3000, 580, P.now(48).jimmy]);
});
test('the other team at the start is one it could really trade with', () => {
  const no = t => assets(D, P, t)[0].no;
  for (const t of teams.order) {
    const u = partner(D, t);
    assert.ok(u !== t && no(u) / no(t) < 11);
    if (no(t) > 3) assert.ok(no(u) < no(t) && no(u) > no(t) * 0.3, `${t} ${no(t)}, ${u} ${no(u)}`);
  }
});
test('who moves up, and whether real teams paid that', () => {
  const fair = weigh(D, [pick(12), later(16), later(48)], [pick(3), pick(105)]);
  assert.equal(fair.up, 'a');
  assert.equal(weigh(D, [pick(3)], [pick(12)]).up, 'b');
  assert.equal(weigh(D, [pick(3)], [pick(12)]).kind, 'cheap');
  assert.equal(weigh(D, [pick(20), pick(25), pick(30)], [pick(18)]).kind, 'dear');
  assert.equal(weigh(D, [pick(3)], []), null);
  // Most of the real swaps since 2024, which the chart was not fitted on, count as fair
  const real = trades.filter(t => t[0] >= 2024 && !t[3][2].length && !t[4][2].length).map(([, , , a, b]) => weigh(D, ...[a, b].map(s => [...s[0].map(pick), ...s[1].map(([, r]) => later((r - 1) * 32 + 16))])));
  assert.ok(real.length > 80 && real.filter(x => x.kind === 'fair').length / real.length > 0.7, `${real.filter(x => x.kind === 'fair').length} of ${real.length}`);
  assert.ok(real.every(x => x.up === 'a'));
});
test('ways to make it even bring it into the range of real trades', () => {
  const [a, b] = ['LV', 'MIA'].map(t => assets(D, P, t)), give = [a[0]], get = [b[0]], free = { a: a.slice(1), b: b.slice(1) };
  const ways = evenUp(D, give, get, free);
  assert.ok(ways.length >= 1 && ways.length <= 3);
  assert.ok(ways.every((w, i) => ways.every((x, j) => i === j || !x.add.every(k => w.add.includes(k)))));
  for (const w of ways) { assert.equal(w.side, 'a'); assert.equal(weigh(D, [...give, ...w.add], get).kind, 'fair'); }
  assert.deepEqual(evenUp(D, [pick(20), pick(100)], [pick(21), pick(90)], free).length, weigh(D, [pick(20), pick(100)], [pick(21), pick(90)]).kind === 'fair' ? 0 : 1);
});
test('every real swap names each pick once, and the first team moves up', () => {
  for (const [year, up, down, gives, gets] of trades) {
    const all = [...gives[0], ...gets[0]], t = `${year} ${up} ${down}`;
    assert.equal(new Set(all).size, all.length, t);
    assert.ok(gets[0][0] < gives[0][0] && all.every(no => no >= 1 && no <= 262), t);
    assert.ok([...gives[1], ...gets[1]].every(([y, r]) => y > year && r >= 1 && r <= 7), t);
  }
  const of = (y, t) => trades.find(x => x[0] === y && x[1] === t && x[4][0][0] <= 13);
  assert.deepEqual(of(2011, 'ATL').slice(3), [[[26, 59, 124], [[2012, 1], [2012, 4]], []], [[6], [], []]]);        // Julio Jones: the second fourth-round pick was one of 2012
  assert.deepEqual(of(2022, 'PHI').slice(3), [[[15, 124, 162, 166], [], []], [[13], [], []]]);                      // Jordan Davis
});
test('a pick keeps its name when the order changes', () => {
  const T = structuredClone(teams), key = t => assets({ ...D, teams: T }, P, t)[0].key, before = key(teams.order[8]);
  for (const p of T.picks) p.slot = 33 - p.slot;
  assert.equal(key(teams.order[8]), before);
});
test('the real swaps closest to it', () => {
  const top = alike(D, trades, [pick(9), pick(61), later(16)], [pick(1)]);
  assert.equal(top.length, 5);
  assert.deepEqual([top[0].year, top[0].mover, top[0].ratio], [2023, 'CAR', null]);            // with a player in it there is no price
  const late = alike(D, trades, [pick(100)], [pick(90)]);
  assert.ok(late.every(x => Math.abs(x.to - 90) < 25 && Math.abs(x.from - 100) < 30));
  assert.deepEqual(alike(D, trades, [later(10)], [pick(90)]), []);
  assert.ok(Math.abs(sum([pick(1)], 'market') / P.now(1).market - 1) < 1e-9);
});
