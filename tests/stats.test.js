import test from 'node:test';
import assert from 'node:assert/strict';
import { useStats, blankMissing } from '../app/js/stats.js';

const season = o => ({ season: 2026, rec_td: 0, sacks: 0, sh_dominator: 0.2, opp_elo: 1500, ...o });
test('stats: a stat nobody has in a season is unknown, not 0', () => {
  const ps = Array.from({ length: 60 }, (_, i) => ({ id: i, seasons: [season({ sacks: i })] }));
  const s = blankMissing(ps)(ps[0].seasons[0]);
  assert.equal(s.rec_td, null); assert.equal(s.sh_dominator, null); assert.equal(s.sacks, 0);
});
test("stats: the class made from PFF replaces the built-in one, with its model", () => {
  const D = { prospects: [{ id: 1, seasons: [] }], ai_model: { a: 1 }, model_report: { auc: 0.9 } };
  const cls = { prospects: [{ id: 2, pff: true, seasons: [season({ rec_td: 20 })] }], model: { built: '2026-12-24', ai: { a: 2 }, report: { auc: 0.97 } } };
  useStats(D, cls);
  assert.deepEqual([D.prospects[0].id, D.prospects[0].seasons[0].rec_td, D.ai_model.a, D.model_report.auc, D.model_report.pff], [2, 20, 2, 0.97, true]);
  useStats(D, { prospects: cls.prospects, model: null });
  assert.equal(D.ai_model.a, 2);
});
