import test from 'node:test';
import assert from 'node:assert/strict';
import { useStats, blankMissing } from '../app/js/stats.js';
import { LEARNED, compile, teamFacts, teamNeeds } from '../app/js/ai/model.js';

const season = o => ({ season: 2026, rec_td: 0, sacks: 0, sh_dominator: 0.2, opp_elo: 1500, ...o });
test('stats: a stat nobody has in a season is unknown, not 0', () => {
  const ps = Array.from({ length: 60 }, (_, i) => ({ id: i, seasons: [season({ sacks: i })] }));
  const s = blankMissing(ps)(ps[0].seasons[0]);
  assert.equal(s.rec_td, null); assert.equal(s.sh_dominator, null); assert.equal(s.sacks, 0);
});
test('stats: with PFF files the starters have grades, and a position with stars is less of a need', () => {
  const starters = () => [{ name: 'Star', pff: 5 }, { name: 'New', pff: 6 }], one = needs => ({ needs });
  const D = { prospects: [], teams: { teams: { NYJ: one({ EDGE: { starters: starters() } }), MIA: one({ EDGE: { starters: starters().slice(1) } }) } } };
  useStats(D, { prospects: [], nfl: { season: 2026, level: { NYJ: { EDGE: 1.2 }, MIA: { EDGE: -0.4 } }, grades: { 5: [90.1, 2026, 2, 70] } } });
  const { NYJ, MIA } = D.teams.teams;
  assert.deepEqual([NYJ.needs.EDGE.starters[0].grade, NYJ.needs.EDGE.starters[1].grade], [[90.1, 2026, 2, 70], undefined]);
  const model = { weights: { 'need|level|0': -0.3 }, needs: { mean: { EDGE: { level: 0 } }, sd: { level: 1 } } }, C = compile(model);
  const edge = team => teamNeeds(C, teamFacts(team, model)).find(n => n.g === 'EDGE').x;
  assert.ok(edge(NYJ) < 1 && edge(MIA) > 1);
  useStats(D, null);
  assert.equal(edge(NYJ), 1);        // no PFF files: only the free facts
});
test("stats: the class made from PFF replaces the built-in one, with its model", () => {
  const D = { prospects: [{ id: 1, seasons: [] }], ai_model: { a: 1 }, model_report: { auc: 0.9 } };
  const cls = { prospects: [{ id: 2, pff: true, seasons: [season({ rec_td: 20 })] }], model: { built: '2026-12-24', ai: { a: 2, learned: LEARNED, weights: { 'qb|r1': 1, 'qb|r2': 1, 'qb|late': 1 } }, report: { auc: 0.97 } } };
  useStats(D, cls);
  assert.deepEqual([D.prospects[0].id, D.prospects[0].seasons[0].rec_td, D.ai_model.a, D.model_report.auc, D.model_report.pff], [2, 20, 2, 0.97, true]);
  useStats(D, { prospects: cls.prospects, model: null });
  assert.equal(D.ai_model.a, 2);
  // Weights from before the AI knew quarterbacks, or learned from past drafts with a mistake in them: the built-in ones stay
  for (const ai of [{ weights: { 'talent|0': 1 }, learned: LEARNED }, { ...cls.model.ai, learned: undefined }, { ...cls.model.ai, learned: '2026-12-24' }]) {
    const old = { ai_model: { a: 1 } };
    useStats(old, { ...cls, model: { ...cls.model, ai } });
    assert.equal(old.ai_model.a, 1);
  }
});
