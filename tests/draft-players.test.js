// Tests for the mock draft engine, who goes where: long shots, quarterbacks, players on no board: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../app/js/draft.js';
import { compile, needOf, playerFacts, topPull } from '../app/js/ai/model.js';
import { odds, waiting } from '../app/js/ai/market.js';
import { parts } from '../app/js/ai/why.js';
import { prospects, teams, chart, model, market, draft } from './draft-data.js';

test('players behind the first 300 of the class go about as often as in real drafts, nearly all of them late', () => {
  // The drafts of 2020 and 2023 to 2026: 28 picks a year from behind the first 300 names of the last boards, 1.2 of them in the first 150
  // picks (computed). Kickers, punters and long snappers: 4.3 a year since 2010, one kicker in rounds 1 and 2 (computed).
  // The same position twice among a team's first six picks: 62% in the drafts of 2017 to 2026 (computed).
  let deep = 0, early = 0, special = 0, teamsOfSix = 0, twice = 0;
  const N = 12;
  for (let s = 0; s < N; s++) {
    const st = draft({ seed: 50 + s * 13 });
    D.advance(st, { stopAtUser: false });
    const rank = D.classRanks(st), by = Object.groupBy(st.picks, p => p.owner);
    for (const l of Object.values(by)) if (l.length >= 6) { teamsOfSix++; if (new Set(l.slice(0, 6).map(p => prospects[p.player].group)).size < 6) twice++; }
    for (const p of st.picks) {
      if (rank.get(p.player) > 300) { deep++; if (p.overall <= 150) early++; }
      if (['K', 'P', 'LS'].includes(prospects[p.player].group)) { special++; assert.ok(p.overall > 40, `a specialist at No. ${p.overall}`); }
    }
  }
  assert.ok(deep / N > 18 && deep / N < 42, `${deep / N} picks from behind the first 300`);
  assert.ok(early / N < 4, `${early / N} of them in the first 150 picks`);
  assert.ok(twice / teamsOfSix > 0.5 && twice / teamsOfSix < 0.72, `${twice / teamsOfSix} of the teams took a position twice`);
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
  assert.ok(want('NYJ') > 1 && want('SEA') < want('NYJ') - 2 && want('BUF') < -1);
});

test('round 1: a team looks elsewhere than where its own first-round picks of the last two drafts went', () => {
  const lately = Object.entries(teams.teams).flatMap(([t, x]) => Object.entries(x.needs).filter(([, n]) => n.recent1).map(([g]) => `${t} ${g}`));
  assert.ok(lately.includes('TEN EDGE') && lately.includes('LAC EDGE') && lately.length > 40 && lately.length < 80, lately.join(', '));
  assert.ok(!lately.some(x => / (QB|K|P)$/.test(x)));                      // quarterbacks have their own study
  const st = draft({}), need = round => needOf(st.C, st.T.TEN, 'EDGE', round), before = [need(1), need(2)];
  st.T.TEN.recent1.EDGE = 0;
  assert.ok(need(1) > before[0] + 0.3 && need(2) === before[1]);
});

test('the very top pulls quarterbacks to the teams that look for one, not to a team with a man of its own', () => {
  const st = draft({ noise: false }), at = t => topPull(st, t, 3), by = f => Object.keys(st.T).filter(t => f(st.T[t].qb.r1)).map(at), look = by(x => x >= 0), set = by(x => x < -1);
  assert.ok(look.length > 5 && set.length > 5);
  assert.deepEqual([Math.min(...look), Math.max(...set) > 0], [Math.max(...look), true]);
  assert.ok(Math.max(...set) < 0.4 * look[0], `${Math.max(...set)} against ${look[0]}`);
});
test('who is at the top of the boards goes early, and safeties get their lift in round 1 only', () => {
  // Until 2026-12-25 one player was in a past draft twice, so the AI had learned that the third best of 2020 was left over: 1.5 of the first 20
  // were still there at pick 29.
  let left = 0;
  const N = 30, last = D.classRanks(draft({}));
  for (let s = 0; s < N; s++) {
    const st = draft({ seed: 700 + s * 17 });
    D.advance(st, { stopAtUser: false, until: 28 });
    for (const i of D.available(st)) if (D.classRanks(st).get(i) <= 20) left++;
  }
  assert.ok(last.size > 250 && left / N < 1.3, `${left / N} of the first 20 still there at pick 29`);
  const st = draft({}), fitted = compile(model), more = name => st.C.w[st.C.idx[name]] - fitted.w[fitted.idx[name]];
  for (const [g, x] of Object.entries(D.TUNING.round1)) assert.ok(Math.abs(more(`pos|${g}|r1`) - x) < 1e-9);
  assert.deepEqual(['pos|S|0', 'pos|CB|r1', 'pos|QB|r1'].map(more), [0, 0, 0]);
});

test('a team with several first-round picks hardly takes a position twice there', () => {
  const S = draft({ seed: 1 });
  for (const g of ['DT', 'EDGE', 'CB']) assert.ok(Math.abs(S.took[g][1][0] - S.took[g][2][0] - D.TUNING.againFirst) < 1e-9);     // round 1 against round 2
  let several = 0, twice = 0;           // 3 of the 103 such teams since 2000 did (computed)
  for (let seed = 1; seed < 25; seed++) {
    const st = draft({ seed }), by = {};
    D.advance(st, { stopAtUser: false, until: 33 });
    for (const p of st.picks.slice(0, 32)) (by[p.owner] ??= []).push(prospects[p.player].group);
    for (const g of Object.values(by)) if (g.length > 1) { several++; twice += new Set(g).size < g.length; }
  }
  assert.ok(several > 60 && twice <= 0.07 * several, `${twice} of ${several}`);
});

test('a calmer day: with the same luck nobody further down the list goes, and it changes nothing about trades', () => {
  let other = 0;
  for (let seed = 1; seed < 40; seed++) {
    const at = calm => { const st = draft({ seed, trades: false }); st.dayScale = [calm, 1, 1, 1, 1, 1, 1]; return st; };
    const [wild, calm] = [1, 0.3].map(at), score = new Map(D.choices(calm, calm.picks[0].owner, 200).map(x => [x.i, x.s])), took = [wild, calm].map(st => { D.advance(st, { stopAtUser: false, until: 1 }); return score.get(st.picks[0].player); });
    assert.ok(took[1] >= took[0], `seed ${seed}`);
    if (took[1] > took[0]) other++;
  }
  assert.ok(other > 3, `${other} of 39 first picks changed`);
  // Nobody knows beforehand what kind of day it is, so what a team fears to lose is the same
  const fear = scale => { const st = draft({ seed: 5 }); st.dayScale = scale; return [...odds(st).cum]; };
  assert.deepEqual(fear([0.3, 1, 1, 1, 1, 1, 1]), fear([1, 1, 1, 1, 1, 1, 1]));
});

test('in rounds 1 to 3 nobody goes who is far down the list of the team that takes him', () => {
  let n = 0;
  for (let seed = 300; seed < 306; seed++) {
    const S = draft({ seed, record: true });
    D.advance(S, { stopAtUser: false, until: 96 });
    S.record.forEach(({ list }, k) => {
      const him = list.find(x => x.i === S.picks[k].player), reach = D.TUNING.dayReach[S.picks[k].round - 1];
      assert.ok(Math.log(list[0].chance / him.chance) <= reach + 1e-9, `seed ${seed}, pick ${k + 1}: place ${him.place}`);
      if (him.place > 1) n++;
    });
  }
  assert.ok(n > 100, `${n} picks weren't the first on the list`);       // the day still decides
});
test('a team that passed on the quarterbacks at the top holds back until the end of round 1', () => {
  const st = draft({ noise: false }), t = st.picks[3].owner, at = (first, overall) => { st.firstPick[t] = first; return topPull(st, t, overall); };
  assert.ok(at(undefined, 1) > at(undefined, 10) && at(undefined, 10) > 0);
  assert.ok(at(4, 10) < -2 && at(4, 18) < 0 && at(4, 18) > at(4, 10));
  assert.deepEqual([at(4, 22), at(10, 11)].map(Math.abs), [0, 0]);       // late in the round it means nothing, and neither does the very next pick
  st.teamTaken[t].QB = 1;
  assert.equal(at(4, 10), 0);
  delete st.teamTaken[t].QB; delete st.firstPick[t];
  // The parts of a score add up to it, also after a pass
  D.advance(st, { stopAtUser: false, until: 3 });
  const i = D.candidates(st).find(({ i }) => st.P[i].group === 'QB').i, first = D.utility(st, t, i, 1, 1, 10), sum = () => Object.values(parts(st, t, i, 1, 1)).reduce((a, b) => a + b, 0);
  st.firstPick[t] = 4; st.picks[3] = { ...st.picks[3], overall: 10 };
  assert.ok(D.utility(st, t, i, 1, 1, 10) < first - 2);
  assert.ok(Math.abs(D.utility(st, t, i, 1, 1, 10) - sum()) < 1e-9);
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
