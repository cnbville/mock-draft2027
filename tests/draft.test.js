// Tests for the mock draft engine: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../app/js/draft.js';
import { featureNames, playerFacts } from '../app/js/ai/model.js';
import { waiting, assetValue, pickOfValue } from '../app/js/ai/market.js';
import { executeTrade } from '../app/js/ai/trades.js';

const j = f => JSON.parse(fs.readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
const prospects = j('prospects'), teams = j('teams'), chart = j('value_chart');
// The app's own model and trade market, so the tests check what the page runs.
const model = j('ai_model'), market = j('trade_market');
const draft = o => D.newDraft({ prospects, teams, chart, model, market, ...o });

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

test('AI trades: the buyer pays about the market price in every round and takes its target', () => {
  let checked = 0, late = 0, n = 0;
  for (let s = 0; s < 20; s++) {
    const st = draft({ seed: 200 + s });
    D.advance(st, { stopAtUser: false });
    for (const t of st.tradeLog) {
      n++;
      if (t.round >= 4) late++;
      // Real draft-day trades 2011-2025 sat between 0.91 and 1.14 of the market chart (10-90%); a few go further.
      if (!t.withPlayer) assert.ok(t.price > 0.75 && t.price < 1.7, `trade at ${t.at} priced ${t.price}`);
      const pick = st.picks[t.at];
      assert.equal(pick.owner, t.buyer);
      if (pick.target != null) { assert.equal(pick.player, pick.target); checked++; }
    }
  }
  assert.ok(checked > 0 && n > 20 * 10, `${n} trades`);
  assert.ok(late > 0, 'day-3 trades happen');
});

test('user trades: a fair offer is accepted, a lowball is refused', () => {
  const st = draft({ seed: 9, userTeams: [teams.order[10]], trades: false });
  const me = teams.order[10];
  const mine = st.picks.map((p, k) => ({ p, k })).filter(x => x.p.owner === me).map(x => x.k);
  const theirs = st.picks.map((p, k) => ({ p, k })).filter(x => x.p.owner !== me && x.p.round === 7).map(x => x.k);
  const low = D.proposeTrade(st, me, [mine[mine.length - 1]], [st.picks.findIndex(p => p.owner !== me && p.round === 1)]);
  assert.equal(low.ok, false);
  const fair = D.proposeTrade(st, me, [mine[0]], [theirs[0]]);
  assert.equal(fair.ok, true);
});

test('simulations: about 257 players drafted per run, sensible first-round shape', () => {
  const s = D.simulate({ prospects, teams, chart, model, market, n: 40 });
  const drafted = s.summary.reduce((a, x) => a + x.drafted, 0);
  assert.ok(Math.abs(drafted - 257) < 1e-6);
  const r1 = {};
  for (const x of s.summary) r1[prospects[x.i].group] = (r1[prospects[x.i].group] ?? 0) + x.r1;
  // Specialists almost never go in round 1; QBs and edge rushers do. Real drafts: one in 27 (Sebastian Janikowski,
  // 2000; published), about 0.04 a draft. The engine's own rate is about 0.02 (computed, 300 drafts), so 40 drafts
  // can draw 2 or 3 by chance. Fail only at 4 or more, which a realistic rate gives about 6% of the time.
  assert.ok((r1.K ?? 0) + (r1.P ?? 0) + (r1.LS ?? 0) < 0.1);
  assert.ok(r1.QB > 1 && r1.EDGE > 1);
  assert.ok(s.round1TradesPerDraft > 2 && s.round1TradesPerDraft < 10);
  // About as many at each position as the drafts of 2015 to 2026 (fewest and most in a year, computed from nflverse's picks).
  const all = {}, real = { QB: [7, 15], RB: [13, 30], WR: [28, 36], TE: [11, 22], CB: [26, 50], S: [8, 24], LB: [13, 33], K: [0, 3], P: [0, 4], LS: [0, 2] };
  for (const x of s.summary) all[prospects[x.i].group] = (all[prospects[x.i].group] ?? 0) + x.drafted;
  for (const [g, [least, most]] of Object.entries(real)) assert.ok(all[g] > 0.8 * least && all[g] < 1.3 * most, `${g} ${all[g]}`);
});

test('players behind the first 300 of the class go about as often as in real drafts, nearly all of them late', () => {
  // The drafts of 2020 and 2023 to 2026: 28 picks a year from behind the first 300 names of the last boards, 1.2 of them in the first 150
  // picks (computed). Kickers, punters and long snappers: 4.3 a year since 2010, one kicker in rounds 1 and 2 (computed).
  let deep = 0, early = 0, special = 0;
  const N = 12;
  for (let s = 0; s < N; s++) {
    const st = draft({ seed: 50 + s * 13 });
    D.advance(st, { stopAtUser: false });
    const rank = D.classRanks(st);
    for (const p of st.picks) {
      if (rank.get(p.player) > 300) { deep++; if (p.overall <= 150) early++; }
      if (['K', 'P', 'LS'].includes(prospects[p.player].group)) { special++; assert.ok(p.overall > 40, `a specialist at No. ${p.overall}`); }
    }
  }
  assert.ok(deep / N > 18 && deep / N < 42, `${deep / N} picks from behind the first 300`);
  assert.ok(early / N < 4, `${early / N} of them in the first 150 picks`);
  assert.ok(special / N > 2 && special / N < 7, `${special / N} specialists`);
});

test('a run in parts counts the same as one run', () => {
  const args = { prospects, teams, chart, model, market }, tally = D.newTally(prospects.length);
  D.addTally(tally, D.runDrafts({ ...args, n: 2, seed: 7 }));
  D.addTally(tally, D.runDrafts({ ...args, n: 1, seed: 7 + 2 * 7919 }));
  assert.deepEqual(D.summary(tally), D.simulate({ ...args, n: 3, seed: 7 }));
});

test('what it costs a player to be on no public board, or far down a long one', () => {
  const p = { group: 'WR', consensus_rank: null, model_rank: 40, ai: { model_rank: 210, guess: true } };
  const off = (q, opts) => playerFacts({ ...p, ...q }, opts).offboard, late = (q, opts) => off(q, opts)[4];
  assert.equal(playerFacts(p).rank, 210);
  assert.equal(late({}), 0.5);                                                    // short boards didn't reach him
  assert.equal(late({ ai: { model_rank: 210 } }), 1);                             // a past draft: on no board of 300 names
  assert.equal(off({ consensus_rank: 210 }), null);
  const long = { consensus_rank: 480, ai: { guess: false } }, at = place => off(long, { place });
  assert.equal(at(300), null);                                                    // the players ahead of him who stay in college don't count
  assert.ok(at(301)[4] > 0 && at(301)[4] < 0.5 && at(500)[4] > at(301)[4] && at(301)[0] > 1);
  assert.ok(late({ ...long, group: 'K' }, { place: 480 }) < late(long, { place: 700 }));   // boards leave kickers out
  assert.equal(playerFacts({ ...p, ...long }, { place: 350 }).rank, 350);
  // Late quarterbacks: boards list more of them than teams want.
  assert.ok(late({ ...long, group: 'QB' }, { place: 280 }) > 0.4 && at(280) === null);
  // Teams look at him where the league sees him that day, so a late name can be among the first ones.
  const st = draft({ seed: 1 }), spot = i => st.look.indexOf(i), by = st.ordered.filter(i => st.P[i].offboard);
  assert.ok(by.some(i => spot(i) < st.ordered.indexOf(i) - 50) && by.some(i => spot(i) > st.ordered.indexOf(i) + 50));
  assert.deepEqual(draft({ noise: false }).look, st.ordered);
});

test('a player\'s place counts among the ones who are in this draft', () => {
  const st = draft({ seed: 4 }), rank = D.classRanks(st), listed = st.ordered.filter(i => st.declared[i] && prospects[i].consensus_rank);
  assert.ok(listed.length > 300);
  for (const i of listed) assert.equal(st.P[i].rank, rank.get(i));
});

test('the most likely draft takes no kicker, punter or long snapper in round 1', () => {
  const st = draft({ noise: false });
  D.advance(st, { stopAtUser: false, until: 32 });
  const spec = st.picks.slice(0, 32).filter(p => ['K', 'P', 'LS'].includes(prospects[p.player].group));
  assert.deepEqual(spec, []);
});

test('quarterbacks: nobody takes two in round 1, and a team trades its own only after drafting a new one there', () => {
  let teamsWithOne = 0;
  for (let s = 0; s < 12; s++) {
    const st = draft({ seed: 700 + s });
    D.advance(st, { stopAtUser: false, until: 105 });
    const by = {};
    for (const p of st.picks.slice(0, 32)) if (st.P[p.player].group === 'QB') by[p.owner] = (by[p.owner] ?? 0) + 1;
    assert.ok(Object.values(by).every(n => n === 1));
    teamsWithOne += Object.keys(by).length;
    for (const t of st.tradeLog) if (t.note === 'traded for a veteran QB') assert.ok(by[t.buyer] || by[t.seller]);
  }
  assert.ok(teamsWithOne > 12);
  // Its own starter's play and age and who it drafted lately decide how much a team wants one: numbers from every draft since 2006.
  const want = t => teams.teams[t].needs.QB.odds.r1;
  for (const [t, x] of Object.entries(teams.teams)) assert.ok(Number.isFinite(x.needs.QB.odds.r1) && Number.isFinite(x.needs.QB.odds.r2) && Number.isFinite(x.needs.QB.odds.late), t);
  assert.ok(want('NYJ') > 1 && want('SEA') < 0 && want('BUF') < -1);
});

test('round 1 trades: the first pick almost never moves, and teams move up as far as real ones', () => {
  let first = 0, far = 0, n = 0;
  for (let s = 0; s < 30; s++) {
    const st = draft({ seed: 40 + s });
    D.advance(st, { stopAtUser: false, until: 32 });
    for (const t of st.tradeLog) if (!t.withPlayer) { n++; if (t.at === 0) first++; if (t.slotsMoved >= 4) far++; }
  }
  // Draft days 2011 to 2026: never, and 64 of 84 trades by four spots or more.
  assert.ok(first <= 3, `${first} of 30`);
  assert.ok(far / n > 0.45, `${far} of ${n} by four spots or more`);
});

test('the first picks: dearer than the rest of the chart, hardly ever offered to you, and never on the cheap', () => {
  const st0 = draft({ seed: 1 }), v = k => assetValue(st0, '_market', k), { a, b } = market.market_chart;
  for (let k = 1; k < 257; k++) assert.ok(v(k) < v(k - 1), 'every pick is worth less than the one before');
  const flat = p => 1000 * Math.exp(-a * (p - 1) ** b);
  assert.ok(v(0) / flat(1) > 1.2 && v(4) / flat(5) > 1.08 && v(15) / flat(16) < 1.02, 'teams paid 1.2 times the chart for picks 1 to 5, 2011 to 2025');
  for (const p of [1, 2, 7, 40, 150]) assert.equal(pickOfValue(st0, v(p - 1)), p);
  // A team that picks 12th is offered a top-five pick about once in four drafts, the first one never, at 90% of its price or more.
  const user = st0.picks[11].owner; let top = 0, first = 0; const paid = [];
  for (let s = 1; s <= 25; s++) {
    const st = draft({ seed: s * 7919, userTeams: [user] });
    while (st.next < 11) {
      const r = D.advance(st, {});
      if (r === 'call') {
        for (const c of st.calls) if (c.kind === 'sell') {
          const sum = l => l.reduce((n, x) => n + assetValue(st, '_market', x), 0);
          paid.push(sum(c.userGives) / sum(c.userGets)); if (st.next < 5) top++; if (st.next === 0) first++;
        }
        st.calls = [];
      } else if (r === 'user') D.makePick(st, D.choices(st, user, 1)[0].i, 'user');
    }
  }
  assert.equal(first, 0);
  assert.ok(top <= 15, `${top} offers of a top-five pick in 25 drafts`);
  assert.ok(paid.length > 5 && paid.every(x => x > 0.82), `the cheapest at ${Math.min(...paid).toFixed(2)} of the price`);
});

test('two picks close together: who won\'t last goes first, and a quarterback never waits', () => {
  // Give one team the 5th and the 12th pick.
  const picks = D.buildPicks(teams), owners = teams.picks.map(p => ({ ...p })), t = picks[4].owner;
  owners.find(p => p.round === 1 && p.slot === 12).owner = t;
  const st = draft({ teams: { ...teams, picks: owners }, noise: false });
  D.advance(st, { stopAtUser: false, until: 4 });
  const list = D.candidates(st), wait = waiting(st, t, list);
  assert.ok(list.every(({ i }) => wait[i] <= 0));
  assert.ok(list.filter(({ i }) => st.P[i].group === 'QB').every(({ i }) => Math.abs(wait[i]) < 1e-9));
  assert.ok(Math.min(...list.map(({ i }) => wait[i])) < -0.01);
  // One pick: nothing to wait for.
  const one = st.teamIds.find(x => st.picks.filter(p => p.owner === x && p.overall <= 40).length === 1 && st.picks.find(p => p.owner === x).overall < 10);
  st.next = st.picks.findIndex(p => p.owner === one);
  assert.equal(waiting(st, one, D.candidates(st)), null);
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

test('your offers: counteroffers, 2028 picks, lowball memory and the clock', () => {
  const me = teams.order[10];
  const st = draft({ seed: 9, userTeams: [me], trades: false });
  assert.equal(D.advance(st), 'user');
  const k = st.next;
  const mine = st.picks.map((p, i) => ({ p, i })).filter(x => x.p.owner === me && x.p.player == null).map(x => x.i);
  // A team a few picks back wants to move up to your pick: it should answer, and a counter it makes must work.
  const later = st.picks.findIndex((p, i) => i > k + 3 && p.owner !== me && p.round === 1);
  const partner = st.picks[later].owner;
  const r1 = D.evaluateOffer(st, me, [k], [later]);
  assert.ok(['accept', 'counter', 'reject'].includes(r1.decision) && r1.reason.length > 3, r1.reason);
  // Your 2028 first for a late first-rounder of theirs: valued on their chart, the pick moves if accepted.
  const fut = st.future[me].find(f => f.round === 1);
  const res = D.proposeTrade(st, me, [fut, mine[2]], [later]);
  if (res.decision === 'counter') {
    const again = D.proposeTrade(st, me, res.counter.give, res.counter.get);
    assert.equal(again.ok, true, again.reason);
  }
  const moved = res.ok || res.decision === 'counter';
  if (moved) assert.ok(st.future[partner].some(f => f.round === 1 && f.original === me), '2028 pick moved');
  // Three lowballs and a team stops taking your calls this round.
  const other = st.picks.findIndex((p, i) => i > k && p.owner !== me && p.owner !== partner && p.round === 1);
  const cheap = mine[mine.length - 1];
  const answers = [0, 1, 2, 3].map(() => D.evaluateOffer(st, me, [cheap], [other]));
  assert.match(answers[3].reason, /done talking|stopped taking/);
  // The clock: about a minute per offer, 10 minutes in round 1.
  let last;
  for (let n = 0; n < 14; n++) last = D.evaluateOffer(st, me, [cheap], [st.picks.findIndex((p, i) => i > k && p.round === 7 && p.owner !== me)]);
  assert.match(last.reason, /time is up/);
});

test('calls: AI teams call you to move up or back, and accepting one makes the trade', () => {
  let seen = 0, accepted = 0;
  for (let s = 0; s < 12 && accepted < 2; s++) {
    const me = teams.order[(s * 5) % 32];
    const st = draft({ seed: 300 + s, userTeams: [me] });
    for (let guard = 0; guard < 400 && st.next < st.picks.length; guard++) {
      const status = D.advance(st);
      if (status === 'call') {
        seen++;
        const c = st.calls[0];
        assert.ok(c.userGives.length && c.userGets.length && c.note);
        const owner = st.picks[c.userGets.find(x => typeof x === 'number')]?.owner;
        if (D.acceptCall(st, c)) {
          accepted++;
          assert.notEqual(owner, me);
          assert.equal(st.picks[c.userGets.find(x => typeof x === 'number')].owner, me);
        }
        st.calls = [];
        continue;
      }
      if (status === 'user') { D.makePick(st, D.choices(st, me, 1)[0].i, 'user'); continue; }
      break;
    }
  }
  assert.ok(seen > 0 && accepted > 0, `${seen} calls, ${accepted} accepted`);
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

test('a counteroffer asks for little more than what your offer is short', () => {
  const st = draft({ userTeams: ['DAL'], seed: 5 });
  while (st.next < 8) { const got = D.advance(st, { until: 8 }); if (got === 'call') st.calls = []; else if (got === 'user') D.makePick(st, D.choices(st, 'DAL', 1)[0].i, 'user'); }
  const v = x => assetValue(st, '_market', x), sum = l => l.reduce((n, x) => n + v(x), 0);
  const [own, ...later] = st.picks.map((_, k) => k).filter(k => k >= st.next && st.picks[k].owner === 'DAL'), pool = [...later, ...st.future.DAL], asked = [];
  for (let k = st.next; k < own; k++) {
    if (st.picks[k].owner === 'DAL') continue;
    const gap = v(k) - v(own), a = pool.filter(x => v(x) < 0.95 * gap).sort((x, y) => v(y) - v(x))[0];
    if (a == null) continue;
    const r = D.evaluateOffer(st, 'DAL', [own, a], [k]);
    if (r.decision !== 'counter') continue;
    asked.push((sum(r.counter.give) - sum(r.counter.get) + gap) / gap);
    assert.equal(D.evaluateOffer(st, 'DAL', r.counter.give, r.counter.get).decision, 'accept', r.reason);
  }
  assert.ok(asked.length > 0 && asked.every(x => x < 1.9), asked.map(x => x.toFixed(2)).join(' '));
});
