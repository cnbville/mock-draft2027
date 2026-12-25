import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCalls, mine, needWord, callsText } from '../app/js/calls.js';
import { needsOf, newDraft, advance } from '../app/js/draft.js';
import { classStamp, pack, unpack } from '../app/js/draft-save.js';
import { draftFile } from '../app/js/draft-export.js';
import { prospects, teams, model, market, chart } from './draft-data.js';

const D = { prospects, teams, value_chart: chart, ai_model: model, trade_market: market, meta: { built: 'today' } }, day = '2026-12-25';
const best = [...D.prospects].sort((a, b) => a.board_rank - b.board_rank), may = best.find(p => !p.decision && p.p_declare < 1), said = best.find(p => p.decision);
const x = (t, g) => needsOf(D, t).find(n => n.g === g).x, start = opts => newDraft({ prospects: D.prospects, teams: D.teams, chart: D.value_chart, model: D.ai_model, market: D.trade_market, ...opts });
const at = p => D.prospects.indexOf(p);

test('your call on a player counts in every draft, and goes without a trace', () => {
  const before = JSON.stringify([may, said]), stamp = classStamp(D);
  applyCalls(D, { enter: { [may.id]: { to: 'out', on: day }, [said.id]: { to: 'out', on: day } } });
  assert.equal(may.p_declare, 0);
  assert.deepEqual(mine(D).players.map(p => p.id).sort(), [may.id, said.id].sort());
  assert.ok(!may.flags.some(f => /may stay|fifth season/.test(f)));
  assert.notEqual(classStamp(D), stamp);
  for (const opts of [{ seed: 1 }, { seed: 2 }, { seed: 3, allDeclare: true }]) assert.equal(start(opts).declared[at(may)], false);
  applyCalls(D, { enter: { [may.id]: { to: 'in', on: day } } });
  assert.equal(may.p_declare, 1);
  assert.equal(said.decision.yours, undefined);
  for (let seed = 1; seed < 30; seed++) assert.ok(start({ seed }).declared[at(may)]);
  applyCalls(D, {});
  assert.deepEqual(JSON.parse(JSON.stringify([may, said])), JSON.parse(before));
  assert.equal(classStamp(D), stamp);
});
test('a report from after your call counts more', () => {
  applyCalls(D, { enter: { [said.id]: { to: 'out', on: '2026-01-01' } } });
  assert.equal(said.decision.status, 'in');
  assert.equal(mine(D).players.length, 0);
});
test('your word on a need is worth what that need is at real teams, for the draft AI too', () => {
  const was = [x('MIA', 'QB'), x('DAL', 'WR')], text = JSON.stringify(D.teams.teams.MIA.needs.QB.starters);
  applyCalls(D, { needs: { MIA: { QB: 'Low', K: 'High' }, DAL: { WR: 'High', QB: 'nonsense' }, XXX: { QB: 'High' } } });
  assert.equal(needWord(x('MIA', 'QB')), 'Low');
  assert.equal(needWord(x('MIA', 'K')), 'High');
  assert.equal(needWord(x('DAL', 'WR')), 'High');
  assert.equal(mine(D).needs.length, 3);
  assert.equal(JSON.stringify(D.teams.teams.MIA.needs.QB.starters), text);       // his starters stay on the page
  const first = () => { let n = 0; for (let seed = 1; seed <= 12; seed++) { const S = start({ seed, trades: false }); advance(S, { until: 32 }); n += S.picks.some(k => k.owner === 'MIA' && k.player != null && S.P[k.player].group === 'QB'); } return n; };
  const low = first();
  applyCalls(D, { needs: { MIA: { QB: 'High' } } });
  assert.ok(low < first() - 3, 'fewer quarterbacks');
  applyCalls(D, {});
  assert.deepEqual([x('MIA', 'QB'), x('DAL', 'WR')], was);
});
test('every word works at every position', () => {
  for (const word of ['High', 'Medium', 'Low']) for (const g of Object.keys(D.teams.teams.KC.needs)) {
    applyCalls(D, { needs: { KC: { [g]: word } } });
    if (!['K', 'P', 'LS'].includes(g)) assert.equal(needWord(x('KC', g)), word, `${g} ${word}`);
  }
  applyCalls(D, {});
});
test('High never makes a need smaller, and Low never a bigger one', () => {
  for (const t of Object.keys(D.teams.teams)) for (const g of ['QB', 'TE', 'OT', 'DT', 'CB']) {
    applyCalls(D, {}); const was = x(t, g);
    applyCalls(D, { needs: { [t]: { [g]: 'High' } } }); assert.ok(x(t, g) >= was, `${t} ${g} High ${x(t, g)} < ${was}`);
    applyCalls(D, { needs: { [t]: { [g]: 'Low' } } }); assert.ok(x(t, g) <= was, `${t} ${g} Low ${x(t, g)} > ${was}`);
    if (needWord(was) === 'Medium') { applyCalls(D, { needs: { [t]: { [g]: 'Medium' } } }); assert.equal(x(t, g), was); }
  }
  applyCalls(D, {});
});
test('a draft notices a call made while it ran, and its Excel file says which calls counted', () => {
  applyCalls(D, { enter: { [may.id]: { to: 'out', on: day } }, needs: { KC: { TE: 'High', QB: 'Low' } } });
  assert.equal(callsText(D), `${may.name} stays in school. Kansas City Chiefs: low need at QB, high need at TE.`);
  const S = Object.assign(start({ seed: 4, record: true }), { seed: 4, stamp: classStamp(D) }), says = () => draftFile({ ...D, byId: new Map() }, S).at(-1).rows.find(r => r[0] === 'Your own calls')?.[1];
  advance(S, { until: 40 });
  assert.equal(says(), callsText(D));
  assert.equal(unpack(D, JSON.parse(JSON.stringify(pack(S, D)))).changed, false);
  applyCalls(D, {});
  assert.equal(says(), 'None now. They changed after this draft started.');
  const again = unpack(D, JSON.parse(JSON.stringify(pack(S, D))));
  assert.equal(again.changed, true);
  assert.equal(again.S.stamp, classStamp(D));
});
test('where you say the league has him is where the draft AI starts him', () => {
  const top = best[0], none = best.find(p => p.consensus_rank == null && p.p_declare > 0.5), before = JSON.stringify([top, none]), stamp = classStamp(D);
  const picks = p => { const out = []; for (let seed = 1; seed <= 10; seed++) { const S = start({ seed, allDeclare: true, trades: false }); advance(S, { until: 130 }); out.push(S.picks.find(k => k.player === at(p))?.overall ?? 200); } return out.sort((a, b) => a - b)[5]; };
  assert.ok(picks(top) <= 8);
  applyCalls(D, { place: { [top.id]: { no: 80, on: day }, [none.id]: { no: 5, on: day }, 1: { no: 3 }, [best[1].id]: { no: 0 }, [best[2].id]: { no: 'x' } } });
  assert.deepEqual(mine(D).places.map(p => p.id).sort(), [top.id, none.id].sort());
  assert.notEqual(classStamp(D), stamp);
  assert.ok(callsText(D).includes(`${top.name}: the league has him around No. 80.`));
  const S = start({ seed: 1, allDeclare: true });
  assert.ok(Math.abs(S.P[at(top)].rank - 80) <= 2 && Math.abs(S.P[at(none)].rank - 5) <= 2, `${S.P[at(top)].rank} ${S.P[at(none)].rank}`);
  assert.equal(S.P[at(top)].modelGap, 0);
  assert.ok(picks(top) > 40, 'he falls');
  assert.ok(picks(none) <= 32, 'he rises');
  applyCalls(D, {});
  assert.equal(JSON.stringify([top, none]), before);
  assert.equal(classStamp(D), stamp);
});
