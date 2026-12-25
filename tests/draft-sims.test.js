// Tests for the mock draft engine, many drafts at once: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../app/js/draft.js';
import { stillThere, bestLeft } from '../app/js/still-there.js';
import { prospects, teams, chart, model, market, draft } from './draft-data.js';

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

test('who is still there when a pick comes up, counted over the drafts of a run', () => {
  const n = 12, seed = 41, opts = { prospects, teams, chart, model, market, n, seed }, s = D.summary(D.addTally(D.runDrafts({ ...opts, n: 5 }), D.runDrafts({ ...opts, n: 7, seed: seed + 5 * 7919 })));
  // The same drafts one by one
  const runs = Array.from({ length: n }, (_, k) => { const st = D.newDraft({ prospects, teams, chart, model, market, seed: seed + k * 7919 }); D.advance(st, { stopAtUser: false }); return st; });
  const order = prospects.map((_, i) => i).filter(i => prospects[i].board_rank != null).sort((a, b) => prospects[a].board_rank - prospects[b].board_rank);
  for (const at of [1, 16, 42, 121, 257]) {
    for (const i of order.slice(0, 150)) {
      const real = runs.filter(st => st.declared[i] && !(st.taken.get(i) < at - 1)).length / n;
      assert.ok(Math.abs(stillThere(s, i, at) - real) < 1e-9, `${prospects[i].name} at ${at}`);
    }
    const list = bestLeft(s, order, at, { least: 0.3, many: 6 });
    assert.deepEqual(list.map(x => x.i), order.filter(i => stillThere(s, i, at) >= 0.3).slice(0, 6));
    assert.deepEqual(bestLeft(s, order, at, { under: 0.3, many: 5 }).map(x => x.i), order.filter(i => stillThere(s, i, at) >= 0.1 && stillThere(s, i, at) < 0.3).slice(0, 5));
  }
  assert.equal(stillThere({ n, summary: [{ i: 0, drafted: 1 }] }, 0, 5), null, 'a run kept by an older version');
});
