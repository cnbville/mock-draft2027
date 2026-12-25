// Tests for the mock draft engine, the picks, the rules, needs and class grades: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../app/js/draft.js';
import { featureNames } from '../app/js/ai/model.js';
import { assetValue } from '../app/js/ai/market.js';
import { executeTrade } from '../app/js/ai/trades.js';
import { teams, model, draft } from './draft-data.js';

test('the draft has 257 picks, every team owns picks, and the order is the projected one', () => {
  const picks = D.buildPicks(teams);
  assert.equal(picks.length, 257);
  assert.deepEqual(picks.map(p => p.overall), picks.map((_, i) => i + 1));
  const owners = new Set(picks.map(p => p.owner));
  assert.ok(owners.size >= 30);
  assert.equal(picks[0].original, teams.order[0]);
  const comp = picks.filter(p => p.comp);
  assert.deepEqual(comp.map(p => [p.round, p.owner]), teams.comp_picks.map(c => [c.round, c.team]));
  assert.ok(comp.every(p => p.for && p.round >= 3));
  for (const p of comp) assert.notEqual(picks[p.overall]?.comp === false && picks[p.overall].round, p.round, 'they end their round');
});

test('a full AI draft fills every pick with a different declared player', () => {
  const st = draft({ seed: 11 });
  assert.equal(D.advance(st, { stopAtUser: false }), 'done');
  const used = st.picks.map(p => p.player);
  assert.ok(used.every(i => i != null));
  assert.equal(new Set(used).size, 257);
  assert.ok(used.every(i => st.declared[i]));
});

test('the same seed gives the same draft', () => {
  const a = draft({ seed: 5 });
  const b = draft({ seed: 5 });
  D.advance(a, { stopAtUser: false });
  D.advance(b, { stopAtUser: false });
  assert.deepEqual(a.picks.map(p => [p.owner, p.player]), b.picks.map(p => [p.owner, p.player]));
});

test('the draft stops for a user team and resumes after the user picks', () => {
  const t = teams.order[5];
  const st = draft({ seed: 3, userTeams: [t], trades: false });
  assert.equal(D.advance(st), 'user');
  assert.equal(st.picks[st.next].owner, t);
  const pick = D.available(st)[0];
  D.makePick(st, pick, 'user');
  assert.equal(st.picks[st.next - 1].player, pick);
  assert.notEqual(D.advance(st), 'done');
});

test('needs on the screens are the draft AI\'s own, and shrink when a team fills one', () => {
  const st = draft({ seed: 2 }), t = 'NYJ', before = D.needsNow(st, t);
  assert.deepEqual(before, D.needsOf({ teams, ai_model: model }, t));
  assert.ok(before.every((n, k) => n.x > 0 && (k === 0 || k > 10 || n.x <= before[k - 1].x)));
  assert.deepEqual(before.slice(-3).map(n => n.g).sort(), ['K', 'LS', 'P']);
  const g = before[0].g, at = st.picks.findIndex(p => p.owner === t);
  st.next = at;
  D.makePick(st, D.available(st).find(i => st.P[i].group === g), 'user');
  assert.ok(D.needsNow(st, t).find(n => n.g === g).x < before[0].x / 1.5);
  assert.deepEqual(D.needsNow(st, t, at), before);
});

test('UDFA rush and class grades cover every team', () => {
  const st = draft({ seed: 4 });
  D.advance(st, { stopAtUser: false });
  const u = D.udfaRush(st);
  assert.ok(u.length > 30);
  assert.equal(new Set(u.map(x => x.i)).size, u.length);
  const g = D.classGrades(st);
  assert.equal(Object.keys(g).length, 32);
});

test('the class grade counts trades: the first pick given away for a pick in round 4 is a bad draft', () => {
  const st = draft({ seed: 3, trades: false }), first = st.picks[0].owner, later = st.picks.findIndex((p, k) => k > 100 && p.owner !== first);
  executeTrade(st, first, st.picks[later].owner, [0], [later]);
  assert.equal(D.advance(st, { stopAtUser: false }), 'done');
  const g = D.classGrades(st), other = st.tradeLog[0].buyer;
  assert.equal(g[first].grade, 'D');
  assert.ok(g[first].trades < -1000 && g[first].trades === -g[other].trades);
  assert.ok(Object.values(g).every(o => o.score <= g[other].score), 'who got it wins');
  const total = st.picks.reduce((n, _, k) => n + assetValue(st, '_market', k), 0);
  assert.ok(Math.abs(Object.values(g).reduce((n, o) => n + o.held, 0) - total) < 1e-6);      // what the teams started with is all there is
});

test('need weights: facts the pick model knows, and nothing from the PFF files in the repo', () => {
  const { weights, before } = JSON.parse(fs.readFileSync(new URL('../data/need-weights.json', import.meta.url)));
  const names = new Set(featureNames());
  for (const w of [weights, before.weights]) {
    assert.ok(Object.keys(w).length >= 30 && Object.keys(w).every(k => names.has(k)));
    assert.ok(!Object.keys(w).some(k => k.startsWith('need|level')));
    assert.ok(w['need|exp_now|0'] > 0 && w['need|ped|0'] < 0);      // an expiring deal raises the need, a high pick at the position lowers it
  }
  assert.ok(!Object.keys(model.weights).some(k => k.startsWith('need|level') && model.weights[k]));
});
