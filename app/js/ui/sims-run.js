// Runs many mock drafts in the background, a few at a time on several processor cores, and publishes the result in shared.sims, so the
// player pages, the Big Board and the team pages see it too. Where web workers don't load, the drafts run on the page itself, in slices.
import { newTally, runDrafts, addTally, summary } from '../draft.js';
import { shared } from '../views/shared.js';

const PART = 5;                 // drafts a worker does at a time
const notify = ev => shared.listeners.forEach(f => f(ev));

export function runSims(D, { n = 200, allDeclare = false, trades = true } = {}) {
  if (shared.running) return shared.running;
  const data = { prospects: D.prospects, teams: D.teams, chart: D.value_chart, model: D.ai_model, market: D.trade_market, allDeclare, trades };
  const first = Math.floor(Math.random() * 2 ** 31), part = (from, size) => ({ n: Math.min(size, n - from), seed: first + from * 104729 });
  shared.running = inWorkers(data, n, part).catch(e => { console.warn('The drafts run on the page instead:', e); return onPage(data, n, part); }).then(tally => {
    shared.sims = { ...summary(tally), allDeclare, trades };
    shared.running = null;
    notify({ done: true });
    return shared.sims;
  });
  return shared.running;
}

function inWorkers(data, n, part) {
  const tally = newTally(data.prospects.length), workers = [];
  let given = 0, timer;
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('no answer from a worker')), 30000);
    const cores = Math.max(1, Math.min(6, Math.ceil(n / PART), (navigator.hardwareConcurrency || 4) - 1));
    for (let i = 0; i < cores; i++) {
      const w = new Worker(new URL('./sims-worker.js', import.meta.url), { type: 'module' });
      const next = () => { if (given < n) { w.postMessage(part(given, PART)); given += PART; } };
      workers.push(w);
      w.onerror = e => { e.preventDefault?.(); reject(new Error(e.message || 'a worker did not load')); };
      w.onmessage = e => {
        if (e.data.error) return reject(new Error(e.data.error));
        clearTimeout(timer);
        addTally(tally, e.data.tally);
        notify({ progress: tally.n / n });
        if (tally.n >= n) resolve(tally); else next();
      };
      w.postMessage({ data });
      next();
    }
  }).finally(() => { clearTimeout(timer); workers.forEach(w => w.terminate()); });
}

async function onPage(data, n, part) {
  const tally = newTally(data.prospects.length);
  while (tally.n < n) {
    runDrafts({ ...data, ...part(tally.n, PART), tally });
    notify({ progress: tally.n / n });
    await new Promise(r => setTimeout(r, 0));     // let the page breathe
  }
  return tally;
}
