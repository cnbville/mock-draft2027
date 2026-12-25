// Tests for leaving a mock draft and coming back to it (app/js/draft-save.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../app/js/draft.js';
import { pack, unpack, packReason, classStamp, backTo } from '../app/js/draft-save.js';
import { onTable } from '../app/js/ai/offers.js';
import { draftFile } from '../app/js/draft-export.js';

const j = f => JSON.parse(fs.readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
const D = { prospects: j('prospects'), teams: j('teams'), value_chart: j('value_chart'), ai_model: j('ai_model'), trade_market: j('trade_market'), meta: j('meta') };
const start = (seed, teams = []) => {
  const S = E.newDraft({ prospects: D.prospects, teams: D.teams, chart: D.value_chart, model: D.ai_model, market: D.trade_market, userTeams: teams, seed, record: true });
  return Object.assign(S, { seed, userTeamsAtStart: teams });
};
// You take the AI's choice, turn down, accept or counter calls in turn and offer a trade now and then, up to pick `until`.
const ask = (S, c) => { const t = onTable(c), k = S.picks.findIndex((p, n) => p.owner === c.team && p.player == null && !t.get.includes(n)); return E.counterCall(S, c, t.give, k < 0 ? t.get : [...t.get, k]); };
function play(S, until) {
  while (S.next < until) {
    const st = E.advance(S, { until });
    if (st === 'call') {
      const c = S.calls[0], how = S.callLog.length % 3;
      if (how === 2) ask(S, c);
      if (S.calls.includes(c)) (how ? E.acceptCall : E.declineCall)(S, c);
    } else if (st === 'user') {
      const team = S.picks[S.next].owner, to = S.picks.findIndex((p, k) => k > S.next + 5 && !S.userTeams.has(p.owner) && p.player == null);
      if (S.next % 3 === 0 && to > 0) { E.proposeTrade(S, team, [S.next], [to]); if (S.picks[S.next].owner !== team) continue; }
      E.makePick(S, E.choices(S, team, 1)[0].i, 'user');
    } else break;
  }
}
const save = (S, d = D) => JSON.parse(JSON.stringify({ draft: pack(S, d), why: S.picks.map((_, k) => packReason(S, d, k)).slice(0, S.next) }));
const said = (S, d = D) => ({ picks: S.picks.map(p => [p.owner, p.how, d.prospects[p.player]?.id]), trades: S.tradeLog.map(t => [t.at, t.buyer, t.seller, t.got, t.gave, t.price]),
  calls: S.callLog, offers: S.offerLog, future: S.future, grades: Object.values(E.classGrades(S)).map(g => [g.grade, g.score]) });

test('a draft saved in the middle goes on exactly as it would have', () => {
  for (const [seed, teams, at] of [[5, ['LV', 'NYJ'], 40], [11, ['KC'], 130], [23, [], 0], [31, ['CHI'], 256]]) {
    const S = start(seed, teams);
    play(S, at);
    const { draft, why } = save(S), back = unpack(D, draft, why);
    assert.equal(back.changed, false);
    assert.deepEqual(back.gone, []);
    assert.equal(back.S.next, at);
    play(S, 257); play(back.S, 257);
    S.udfa = E.udfaRush(S); back.S.udfa = E.udfaRush(back.S);
    assert.deepEqual(said(back.S), said(S));
    assert.deepEqual(back.S.udfa, S.udfa);
    assert.equal(new Set(back.S.picks.map(p => p.player)).size, 257);
    // The Excel file has the same rows, up to the rounding of the reasons.
    const near = v => (typeof v === 'number' ? +v.toPrecision(3) : v), rows = s => draftFile(D, s, {}).slice(0, 3).map(x => x.rows.map(r => (Array.isArray(r) ? r.map(near) : r)));
    assert.equal(rows(back.S)[0].length, 257);
    assert.deepEqual(rows(back.S)[0].map(r => r.slice(0, 12)), rows(S)[0].map(r => r.slice(0, 12)));
    assert.equal(rows(back.S)[1].length, rows(S)[1].length);
  }
});

test('a draft saved in the middle of talks: their counter is still on the table', () => {
  let n = 0;
  for (let seed = 1; seed < 12 && n < 3; seed++) {
    const S = start(seed, ['DET', 'LV', 'KC']); let got;
    while ((got = E.advance(S)) !== 'done') {
      if (got === 'user') { E.makePick(S, E.choices(S, S.picks[S.next].owner, 1)[0].i, 'user'); continue; }
      const c = S.calls[0], res = ask(S, c);
      if (!res.counter) { while (S.calls.length) E.declineCall(S, S.calls[0]); continue; }
      const { S: back } = unpack(D, save(S).draft), [a, b] = [S, back].map(s => [onTable(s.calls[0]), ask(s, s.calls[0]).reason, s.offerLog.at(-1), s.calls.length]);
      assert.deepEqual(a, b); n++;
      break;
    }
  }
  assert.equal(n, 3);
});

test('needs that a veteran trade changed are kept', () => {
  for (let seed = 1; seed < 60; seed++) {
    const S = start(seed); play(S, 90);
    const t = S.tradeLog.find(x => x.withPlayer);
    if (!t) continue;
    const { S: back } = unpack(D, save(S).draft);
    for (const team of [t.buyer, t.seller]) assert.deepEqual(back.T[team].need, S.T[team].need);
    assert.deepEqual([...back.vetsMoved], [...S.vetsMoved]);
    return;
  }
  assert.fail('no veteran trade in 60 drafts');
});

test('a newer class: the picks stay who they were, also players who left the class, and the draft can go on', () => {
  const S = start(8, ['LV']); play(S, 60);
  const { draft, why } = save(S), left = [3, 30, 50].map(k => D.prospects[S.picks[k].player]);
  const later = { ...D, meta: { ...D.meta, built: '2027-01-22' }, prospects: D.prospects.filter(p => !left.includes(p)).reverse() };
  const back = unpack(later, draft, why);
  assert.equal(back.changed, true);
  assert.deepEqual(back.gone.sort(), left.map(p => p.name).sort());
  assert.deepEqual(back.S.picks.slice(0, 60).map(p => back.D.prospects[p.player].name), S.picks.slice(0, 60).map(p => D.prospects[p.player].name));
  play(back.S, 257);
  assert.equal(new Set(back.S.picks.map(p => p.player)).size, 257);
  assert.ok(back.S.record.slice(0, 60).every(x => x.list.length >= 5));
  assert.equal(draftFile(back.D, back.S, {})[0].rows.length, 257);
  assert.notEqual(classStamp(later), classStamp(D));
  assert.equal(unpack(D, { version: 99 }), null, 'a draft from a newer app is left alone');
});

test('back to one of your picks: the same choice gives the same draft, another one keeps everything before it', () => {
  for (const [seed, teams] of [[5, ['LV', 'NYJ']], [11, ['KC']], [19, ['SEA', 'DAL', 'TEN']]]) {
    const S = start(seed, teams);
    play(S, 257);
    const { draft, why } = save(S), marks = draft.marks.map(m => m.k), first = k => S.picks.slice(0, k).map(p => [p.owner, p.player, p.how]);
    assert.ok(marks.length >= S.picks.filter(p => teams.includes(p.owner)).length && marks.every((k, i) => !i || k > marks[i - 1]));
    for (const k of [marks[0], marks[3], marks.at(-2)]) {
      const { S: same, changed } = unpack(D, JSON.parse(JSON.stringify(backTo(draft, k))), why);
      assert.equal(changed, false);
      assert.deepEqual([same.next, [...same.userTeams], same.picks.slice(k).every(p => p.player == null), same.record.length], [k, teams, true, k]);
      const kept = S.tradeLog.slice(0, same.tradeLog.length);                      // a trade that got you the pick stays
      assert.ok(kept.every(t => t.at <= k) && kept.length >= S.tradeLog.filter(t => t.at < k).length);
      assert.deepEqual(same.marks.map(m => m.k), marks.filter(x => x < k));
      play(same, 257);
      assert.deepEqual(said(same), said(S));
      // Somebody else there: what came before stays, nobody goes twice, and no pick of this year or next gets lost
      const { S: other } = unpack(D, backTo(draft, k), why), st = E.advance(other, { until: k + 1 });
      while (other.calls.length) E.declineCall(other, other.calls[0]);
      assert.ok(['call', 'user'].includes(st));
      const team = other.picks[k].owner, pick = E.choices(other, team, 8).map(c => c.i).filter(i => i !== S.picks[k].player).at(-1);
      E.makePick(other, pick, 'user'); play(other, 257);
      assert.equal(other.picks[k].player, pick);
      assert.deepEqual(other.picks.slice(0, k).map(p => [p.owner, p.player, p.how]), first(k));
      assert.equal(new Set(other.picks.map(p => p.player)).size, 257);
      const due = s => Object.values(s.future).flat().map(f => `${f.season} ${f.round} ${f.original}`).sort();
      assert.deepEqual(due(other), due(start(seed, teams)));
      assert.ok(Object.entries(other.teamTaken).every(([t, x]) => Object.values(x).reduce((a, b) => a + b, 0) === other.picks.filter(p => p.owner === t).length));
    }
  }
});

test('back to a pick the AI made for you, or that you traded away; not to anybody else\'s', () => {
  const S = start(3, ['ATL']); play(S, 30);
  for (const c of [...S.calls]) E.declineCall(S, c);
  S.userTeams.clear();                                      // Sim to the end
  E.advance(S);
  const { draft, why } = save(S), last = draft.marks.at(-1).k, x = unpack(D, backTo(draft, last), why).S;
  assert.ok(last > 150);
  assert.deepEqual([[...x.userTeams], x.next, E.advance(x) !== 'done'], [['ATL'], last, true]);
  assert.equal(backTo(draft, S.picks.findIndex(p => p.owner !== 'ATL' && !draft.marks.some(m => m.k === p.overall - 1))), null);
  assert.equal(backTo({ ...draft, marks: undefined }, last), null, 'a draft saved by an older version');
  // A veteran trade after that pick is undone too
  for (let seed = 1; seed < 80; seed++) {
    const V = start(seed, ['DAL']); play(V, 200);
    const t = V.tradeLog.find(q => q.withPlayer), before = t && V.marks.filter(m => m.k < t.at).at(-1), fresh = start(seed, ['DAL']);
    if (!before || V.tradeLog.filter(q => q.withPlayer && q.at < before.k).length) continue;
    const y = unpack(D, backTo(pack(V, D), before.k)).S;
    assert.notDeepEqual(V.T[t.buyer].need, fresh.T[t.buyer].need);
    assert.deepEqual([y.T[t.buyer].need, y.T[t.seller].need, [...y.vetsMoved]], [fresh.T[t.buyer].need, fresh.T[t.seller].need, []]);
    return;
  }
  assert.fail('no veteran trade in 80 drafts');
});
