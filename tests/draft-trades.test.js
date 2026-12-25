// Tests for the mock draft engine, trades between teams, your offers and the calls you get: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../app/js/draft.js';
import { assetValue, buyerMax, moreFirsts, picksOf, pickOfValue } from '../app/js/ai/market.js';
import { onTable, sameDeal } from '../app/js/ai/offers.js';
import { executeTrade, goodPartners } from '../app/js/ai/trades.js';
import { teams, chart, market, draft } from './draft-data.js';

test('AI trades: the buyer pays about the market price in every round and takes its target', () => {
  let checked = 0, late = 0, n = 0, odd = 0;
  for (let s = 0; s < 20; s++) {
    const st = draft({ seed: 200 + s });
    D.advance(st, { stopAtUser: false });
    for (const t of st.tradeLog) {
      n++;
      if (t.round >= 4) late++;
      // Real draft-day trades 2011-2025 sat between 0.91 and 1.14 of the market chart (10-90%); a few go further.
      if (!t.withPlayer) assert.ok(t.price > 0.65 && t.price < 1.7, `trade at ${t.at} priced ${t.price}`);
      if (!t.withPlayer && t.price < 0.75) odd++;
      if (!t.withPlayer) assert.ok(t.gave.length > 1, `${t.seller} moved down for nothing at ${t.at}`);
      const pick = st.picks[t.at];
      assert.equal(pick.owner, t.buyer);
      if (pick.target != null) { assert.equal(pick.player, pick.target); checked++; }
    }
  }
  assert.ok(checked > 0 && n > 20 * 10, `${n} trades`);
  assert.ok(odd <= n / 200, `${odd} of ${n} trades below 0.75`);      // about one in 5,000
  assert.ok(late > 0, 'day-3 trades happen');
});
test('a team moves up for the first player on its own list, and he is what "Why" says', () => {
  let n = 0;
  for (let seed = 300; seed < 306; seed++) {
    const S = draft({ seed, record: true });
    D.advance(S, { stopAtUser: false });
    S.picks.forEach((p, k) => {
      if (p.target == null) return;
      n++;
      assert.equal(S.record[k].list[0].i, p.player, `seed ${seed}, pick ${p.overall}`);
      assert.ok(S.record[k].list.every(x => !x.wait));                                // it doesn't wait for its next pick
    });
  }
  assert.ok(n > 100, `${n} moves up`);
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
        assert.ok((c.kind === 'buy' ? c.userGets : c.userGives).length > 1, 'who moves up adds something');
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

test('rivals in a division trade less, and a team that moved down hardly buys the pick right behind', () => {
  const st = draft({ seed: 3 }), div = t => teams.teams[t].division, own = k => st.picks[k].owner, { division, buyBack } = st.tuning;
  const rivals = st.teamIds.filter(t => t !== 'DAL' && div(t) === div('DAL')), far = st.teamIds.filter(t => div(t) !== div('DAL'));
  assert.equal(rivals.length, 3);
  assert.equal(goodPartners(st, 'DAL', rivals[0], 20), division);
  assert.equal(goodPartners(st, 'DAL', far[0], 20), 1);
  // Pick 11 is sold: the seller stays away from the next ones, the buyer doesn't, and further back it is as before.
  const s = own(10), b = st.teamIds.find(t => t !== s && div(t) !== div(s) && st.picks.some(p => p.owner === t && p.overall > 11)), o = st.teamIds.find(t => ![s, b].includes(t) && div(t) !== div(s) && div(t) !== div(b));
  executeTrade(st, b, s, [st.picks.findIndex(p => p.owner === b && p.overall > 11), st.future[b][2]], [10]);
  assert.equal(goodPartners(st, s, o, 11), buyBack[0][1]);
  assert.equal(goodPartners(st, s, o, 60), 1);
  assert.equal(goodPartners(st, b, o, 11), 1);
  assert.equal(goodPartners(st, s, o, 5), 1);                  // a pick in front of it is a real move up
  assert.ok(goodPartners(st, s, o, 11) < goodPartners(st, s, o, 24));
});

test('a team with three first-round picks hardly buys a fourth', () => {
  const S = draft({ seed: 3 }), first = S.picks.map((p, k) => k).filter(k => S.picks[k].round === 1), next = S.picks.findIndex(p => p.overall === first.length + 8), team = S.picks[next].owner;
  const other = S.teamIds.find(t => t !== team), at = first.at(-5), { moreFirsts: by } = S.tuning;
  const hold = (st, n) => first.slice(0, at).forEach((k, i) => { st.picks[k].owner = i < n ? team : other; });
  for (const k of first) if (S.picks[k].owner === team) S.picks[k].owner = other;
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(n => (hold(S, n), moreFirsts(S, team, at, next))), [1, 1, 1, by[1][1], by[2][1], by[2][1]]);
  assert.equal(moreFirsts(S, team, 2, 4), 1);                                         // moving up within round 1
  assert.equal(moreFirsts(S, team, next, next + 20), 1);                              // and in round 2
  // What it would pay for a pick late in round 1, with two and with three already made there. Not where the most anybody pays (maxOverpay) holds it down.
  let two = 0, three = 0;
  for (let seed = 1; seed < 13; seed++) {
    const st = draft({ seed });
    D.advance(st, { stopAtUser: false, until: at });
    const j = st.picks.findIndex((p, k) => k > first.at(-1) && p.owner === team);
    if (j < 0 || j - at > 40) continue;
    hold(st, 2); const a = buyerMax(st, team, at, j);
    if (!a || a.max >= a.gap * st.tuning.maxOverpay) continue;
    hold(st, 3); two += a.max; three += buyerMax(st, team, at, j)?.max ?? 0;
  }
  assert.ok(two > 0 && three <= by[1][1] * two + 1e-6, `${two} with two, ${three} with three`);
});

test('calls: no team asks far more than the move is worth, and after a no it only calls again with more', () => {
  let sells = 0, buys = 0;
  for (let n = 0; n < 6; n++) {
    const mine = st => st.teamIds.filter((_, i) => i % 4 === n % 4), st0 = draft({}), users = mine(st0), st = draft({ seed: 900 + n, userTeams: users }), said = new Map();
    const v = l => l.reduce((a, x) => a + assetValue(st, '_market', x), 0);
    for (let guard = 0; guard < 2000 && st.next < st.picks.length; guard++) {
      const got = D.advance(st);
      if (got === 'user') { D.makePick(st, D.choices(st, st.picks[st.next].owner, 1)[0].i, 'user'); continue; }
      if (got !== 'call') break;
      for (const c of [...st.calls]) {
        const price = c.kind === 'buy' ? v(c.userGets) / v(c.userGives) : v(c.userGives) / v(c.userGets);
        assert.match(c.note, new RegExp(`^The ${teams.teams[c.team].name.split(' ').at(-1)} (want|are) `));
        if (c.kind === 'sell') { sells++; assert.ok(price <= st.tuning.askMost[st.picks[c.at].round - 1] + 1e-9, `${c.note} ${price}`); }
        else {
          const k = [c.team, c.user, c.target].join(); buys++;
          if (said.has(k)) assert.ok(price > said.get(k) + 0.01, `${c.note} the same offer again`);
          said.set(k, price);
        }
        D.declineCall(st, c);
      }
    }
  }
  assert.ok(sells > 100 && buys > 50, `${sells} ${buys}`);
});

test('countering a call: the team stands by what it offered, comes closer, and hangs up after three lowballs', () => {
  const seen = { same: 0, counter: 0, closer: 0, first: 0, over: 0 };
  for (let n = 0; n < 4; n++) {
    const st = draft({ seed: 60 + n, userTeams: teams.order.filter((_, i) => i % 4 === n) }), v = l => l.reduce((a, x) => a + assetValue(st, '_market', x), 0), done = [];
    for (let calls = 0; ;) {
      const got = D.advance(st);
      if (got === 'user') { D.makePick(st, D.choices(st, st.picks[st.next].owner, 1)[0].i, 'user'); continue; }
      if (got !== 'call') break;
      const c = st.calls[0], round = st.picks[c.at].round, how = calls++ % 4, first = { give: c.userGives, get: c.userGets };
      assert.ok(!done.includes(`${round} ${c.team}`), 'a team that hung up calls again in the same round');
      const send = o => D.counterCall(st, c, o.give, o.get), gone = answer => { assert.equal(st.callLog.at(-1).answer, answer); assert.ok(!st.calls.includes(c)); };
      const deal = o => { assert.ok(o.get.every(x => typeof x !== 'number' || st.picks[x].owner === c.user)); assert.equal(st.picks[c.at].target ?? null, c.kind === 'buy' && o.give.includes(c.at) ? c.target : null); };
      if (how === 0) {                                          // its own offer, sent back in another order
        assert.equal(send({ give: [...first.give].reverse(), get: [...first.get].reverse() }).ok, true); gone('countered'); deal(first); seen.same++; continue;
      }
      if (how === 1) {                                          // three times next to nothing for it
        const last = picksOf(st, c.user).at(-1), res = [1, 2, 3].map(() => send({ give: [last], get: first.get })).at(-1);
        if (res.over) { gone('over'); done.push(`${round} ${c.team}`); seen.over++; } else if (st.calls.includes(c)) D.declineCall(st, c);
        continue;
      }
      // One more pick of theirs, worth about a tenth of the pick on the clock
      const more = picksOf(st, c.team).filter(k => !first.get.includes(k) && v([k]) < 0.15 * v([c.at]))[0], res = more == null ? null : send({ give: first.give, get: [...first.get, more] });
      if (res?.counter) {
        seen.counter++;
        assert.ok(sameDeal(onTable(c), res.counter));
        if (v(res.counter.get) - v(res.counter.give) > v(first.get) - v(first.give)) seen.closer++;
        if (how === 2) { assert.equal(D.acceptCall(st, c), true); gone('accepted'); deal(res.counter); } else { assert.equal(send(first).ok, true); deal(first); seen.first++; }       // back to its first offer
      } else if (st.calls.includes(c)) { assert.match(res?.reason ?? 'Our offer stands.', /Our offer stands\.$|time is up/); D.declineCall(st, c); }
    }
  }
  assert.ok(seen.same > 20 && seen.over > 10 && seen.counter > 20 && seen.first > 5 && seen.closer > 0.6 * seen.counter, JSON.stringify(seen));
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
