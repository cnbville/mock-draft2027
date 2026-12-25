// Tests for leaving a mock draft and coming back to it (app/js/draft-save.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as E from '../app/js/draft.js';
import { pack, unpack, packReason, classStamp } from '../app/js/draft-save.js';
import { draftFile } from '../app/js/draft-export.js';

const j = f => JSON.parse(fs.readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
const D = { prospects: j('prospects'), teams: j('teams'), value_chart: j('value_chart'), ai_model: j('ai_model'), trade_market: j('trade_market'), meta: j('meta') };
const start = (seed, teams = []) => {
  const S = E.newDraft({ prospects: D.prospects, teams: D.teams, chart: D.value_chart, model: D.ai_model, market: D.trade_market, userTeams: teams, seed, record: true });
  return Object.assign(S, { seed, userTeamsAtStart: teams });
};
// You take the AI's choice, accept every other call and offer a trade now and then, up to pick `until`.
function play(S, until) {
  let calls = S.callLog.length;
  while (S.next < until) {
    const st = E.advance(S, { until });
    if (st === 'call') { const c = S.calls[0]; if (calls++ % 2) E.acceptCall(S, c); else E.declineCall(S, c); } else if (st === 'user') {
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
