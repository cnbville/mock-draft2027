// State shared between views: the latest simulation run.
import { newTally, simulate } from '../draft.js';

export const shared = { sims: null, running: null, listeners: new Set() };

export function runSims(D, { n = 200, allDeclare = false, trades = true } = {}) {
  if (shared.running) return shared.running;
  shared.running = new Promise(resolve => {
    // Run in small slices so the page stays responsive. All slices count into one tally.
    const slice = 20, tally = newTally(D.prospects.length), first = Math.floor(Math.random() * 2 ** 31);
    const step = () => {
      const sims = simulate({ prospects: D.prospects, teams: D.teams, chart: D.value_chart, model: D.ai_model, market: D.trade_market,
        n: Math.min(slice, n - tally.n), seed: first + tally.n * 104729, allDeclare, trades, tally });
      shared.listeners.forEach(f => f({ progress: tally.n / n }));
      if (tally.n < n) setTimeout(step, 0);
      else {
        shared.sims = { ...sims, allDeclare, trades };
        shared.running = null;
        shared.listeners.forEach(f => f({ done: true }));
        resolve(shared.sims);
      }
    };
    setTimeout(step, 0);
  });
  return shared.running;
}
