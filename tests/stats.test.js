import test from 'node:test';
import assert from 'node:assert/strict';
import { useStats, blankMissing } from '../app/js/stats.js';

const season = o => ({ season: 2026, rec_td: 0, sacks: 0, sh_dominator: 0.2, opp_elo: 1500, ...o });
test('stats: a stat nobody has in a season is unknown, not 0', () => {
  const ps = Array.from({ length: 60 }, (_, i) => ({ id: i, seasons: [season({ sacks: i })] }));
  const s = blankMissing(ps)(ps[0].seasons[0]);
  assert.equal(s.rec_td, null); assert.equal(s.sh_dominator, null); assert.equal(s.sacks, 0);
});
test("stats: PFF's seasons replace the free ones and keep the opponent rating", () => {
  const D = { prospects: [{ id: 1, seasons: [season()] }, { id: 2, seasons: [season()] }] };
  useStats(D, { 1: [{ season: 2026, rec_td: 20 }, { season: 2025, rec_td: 9 }] });
  assert.deepEqual(D.prospects[0].seasons, [{ season: 2026, rec_td: 20, opp_elo: 1500 }, { season: 2025, rec_td: 9, opp_elo: null }]);
  assert.equal(D.prospects[0].pff, true); assert.equal(D.prospects[1].pff, false);
});
