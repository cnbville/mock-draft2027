// The mock draft's export: what each team weighed, and the file made from it
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newDraft, advance, makePick, available, proposeTrade, counterCall, declineCall } from '../app/js/draft.js';
import { draftFile } from '../app/js/draft-export.js';
import { workbook } from '../app/js/xlsx.js';
import { against, shortList } from '../app/js/ai/why.js';

const j = f => JSON.parse(fs.readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
const D = { prospects: j('prospects'), teams: j('teams'), value_chart: j('value_chart'), ai_model: j('ai_model'), trade_market: j('trade_market'), meta: j('meta') };
const ME = D.teams.order[3];
const start = more => Object.assign(newDraft({ prospects: D.prospects, teams: D.teams, chart: D.value_chart, model: D.ai_model, market: D.trade_market, seed: 21, ...more }), { seed: 21 });
const sum = (parts, skip) => Object.entries(parts).reduce((a, [k, v]) => a + (k === skip ? 0 : v), 0);

test('recording what teams weigh leaves the draft as it is', () => {
  const [a, b] = [false, true].map(record => { const S = start({ record }); advance(S, { stopAtUser: false }); return S; });
  assert.deepEqual(a.picks.map(p => [p.owner, p.player]), b.picks.map(p => [p.owner, p.player]));
  assert.equal(a.record, null);
  assert.equal(b.record.length, 257);
});

test('the parts add up to the score, and the AI takes the highest one', () => {
  const S = start({ record: true });
  for (let k = 0; k < 60; k++) {
    advance(S, { stopAtUser: false, until: k + 1 });
    const { list, drawn } = S.record[k], took = list.find(x => x.i === S.picks[k].player);
    for (const x of list) assert.ok(Math.abs(sum(x.parts, 'luck') - x.score) < 1e-9);
    if (drawn) assert.ok(list.every(x => sum(x.parts) <= sum(took.parts) + 1e-9), `pick ${k + 1}`);
    else assert.equal(S.picks[k].target, took.i);                      // it had moved up for him
    assert.equal(list[0].place, 1);
    assert.ok(list.every((x, n) => x.chance <= (list[n - 1]?.chance ?? 1)) && list.reduce((a, x) => a + x.chance, 0) <= 1 + 1e-9);
  }
});

test('the file holds every pick, trade, call and offer, also in the middle of a draft', async () => {
  const S = start({ record: true, userTeams: [ME] });
  S.userTeamsAtStart = [ME];
  let mine = 0;
  while (S.next < 120) {
    const st = advance(S, { until: 120 });
    if (st === 'call') for (let c; (c = S.calls[0]);) { counterCall(S, c, c.userGives.slice(0, 1), c.userGets); if (S.calls.includes(c)) declineCall(S, c); }
    if (st !== 'user') continue;
    if (!mine) assert.equal(proposeTrade(S, ME, [S.picks.findLastIndex(p => p.owner === ME)], [S.picks.findIndex((p, k) => k > S.next && p.owner !== ME)]).ok, false);
    makePick(S, available(S)[mine++ ? 0 : 400], 'user');               // first someone no team would look at
  }
  const sheets = draftFile(D, S, { seed: 21 }), by = Object.fromEntries(sheets.map(s => [s.name, s]));
  const col = (s, name) => { const n = s.cols.findIndex(c => c.label === name); assert.ok(n >= 0, name); return s.rows.map(r => r[n]); };
  assert.deepEqual(sheets.map(s => s.name), ['Picks', 'What they weighed', 'Trades', 'Your calls and offers', 'Teams', 'Class', 'About']);
  for (const s of sheets.slice(0, -1)) for (const r of s.rows) assert.equal(r.length, s.cols.length, s.name);
  assert.equal(by.Picks.rows.length, 120);
  assert.equal(col(by.Picks, 'Picked by').filter(x => x === 'You').length, mine);
  assert.ok(col(by.Picks, 'Score').every(Number.isFinite) && col(by.Picks, 'Place on the team\'s list').every(x => x > 0));
  assert.equal(col(by['What they weighed'], 'Taken').filter(Boolean).length, 120);
  assert.equal(by.Trades.rows.length, S.tradeLog.length);
  assert.equal(by['Your calls and offers'].rows.length, 2 * S.callLog.length + 1);        // every call was countered once
  assert.ok(S.callLog.length > 1 && col(by['Your calls and offers'], 'Answer').every(Boolean));
  assert.equal(col(by.Class, 'Drafted at').filter(Boolean).length, 120);
  assert.deepEqual([col(by.Class, 'Expected pick'), col(by.Class, 'Chance to be drafted, %')], [S.ordered.map(i => D.prospects[i].mid_pick), S.ordered.map(i => 100 * D.prospects[i].p_taken)]);   // as on the pages
  // Every number that isn't plain from its heading is explained on the last sheet
  const plain = ['Pick', 'Round', 'At pick', 'Picks', 'Drafted at', 'Worth, you get'], told = by.About.rows.map(r => r[0]);
  for (const c of sheets.flatMap(s => s.cols)) if (typeof c.type === 'number') assert.ok(plain.includes(c.label) || c.label.startsWith('Need ') || told.includes(c.label), c.label);
  assert.ok((await workbook(sheets)).length > 50000);
});

test('why him and not another one: the differences add up, and the player taken is on the short list', () => {
  const S = start({ record: true });
  advance(S, { stopAtUser: false });
  for (const [k, p] of S.picks.entries()) {
    const list = shortList(S.record[k].list, p.player), him = list.find(x => x.i === p.player);
    assert.ok(him && list.length >= 5 && list.length <= 6, `pick ${k + 1}`);
    for (const x of list) {
      const d = against(him.parts, x.parts), left = sum(him.parts) - sum(x.parts) - d.reduce((a, y) => a + y.d, 0);
      assert.ok(Math.abs(left) < 0.05 * 13 && d.every((y, n) => !n || Math.abs(y.d) <= Math.abs(d[n - 1].d)));
      if (x !== him && S.record[k].drawn) assert.ok(d.some(y => y.d > 0), 'something spoke for him');
    }
  }
  assert.deepEqual(against(S.record[0].list[0].parts, S.record[0].list[0].parts), []);
});
