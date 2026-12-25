// Runs many mock drafts in the background, a few at a time on several processor cores, and publishes the result in shared.sims, so the
// player pages, the Big Board and the team pages see it too. Where web workers don't load, the drafts run on the page itself, in slices.
//   runSims(D, opts)   one run at a time. stopSims() ends it early: the drafts done by then are the result, unless they are too few
//   restoreSims(D)     the last result, kept on this computer while the class, the boards, the draft order and the app's version are the ones it ran on
import { newTally, runDrafts, addTally, summary } from '../draft.js';
import { classStamp } from '../draft-save.js';
import { NEWS } from '../news.js';
import { shared } from '../views/shared.js';

const PART = 5;                 // drafts a worker does at a time
export const FEWEST = 25;       // a stopped run with fewer drafts than this says too little, so the result before it stays
const KEY = 'md27.sims';
const notify = ev => shared.listeners.forEach(f => f(ev));
let stop = null;
export const stopSims = () => stop?.();

export function runSims(D, { n = 200, allDeclare = false, trades = true } = {}) {
  if (shared.running) return shared.running;
  const data = { prospects: D.prospects, teams: D.teams, chart: D.value_chart, model: D.ai_model, market: D.trade_market, allDeclare, trades, calls: D.calls };
  let stopped = false;
  const halt = { on: () => stopped, wait: new Promise(r => { stop = () => { stopped = true; r(); }; }) };
  const first = Math.floor(Math.random() * 2 ** 31), part = (from, size) => ({ n: Math.min(size, n - from), seed: first + from * 104729 });
  shared.running = inWorkers(data, n, part, halt).catch(e => { console.warn('The drafts run on the page instead:', e); return onPage(data, n, part, halt); }).then(tally => {
    const enough = tally.n >= Math.min(n, FEWEST);
    if (enough) { shared.sims = { ...summary(tally), allDeclare, trades, day: today(), calls: data.calls }; keep(D); }
    shared.running = null; stop = null;
    notify({ done: true, stopped, n: tally.n, enough });
    return shared.sims;
  });
  return shared.running;
}

function inWorkers(data, n, part, halt) {
  const tally = newTally(data.prospects.length), workers = [];
  let given = 0, timer;
  return new Promise((resolve, reject) => {
    halt.wait.then(() => resolve(tally));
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

async function onPage(data, n, part, halt) {
  const tally = newTally(data.prospects.length);
  while (tally.n < n && !halt.on()) {
    runDrafts({ ...data, ...part(tally.n, PART), tally });
    notify({ progress: tally.n / n });
    await new Promise(r => setTimeout(r, 0));     // let the page breathe
  }
  return tally;
}

const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
// A new version of the app drafts in another way, so the drafts of the one before no longer count
const stampOf = D => `${classStamp(D)} ${D.teams.order.join(' ')} ${NEWS[0].id}`;
const short = x => (x == null ? null : +x.toPrecision(4));

// Players by id, so the file does not depend on their order
function keep(D) {
  const s = shared.sims, id = i => D.prospects[i].id;
  try {
    localStorage.setItem(KEY, JSON.stringify({ stamp: stampOf(D), n: s.n, allDeclare: s.allDeclare, trades: s.trades, day: s.day, r1: s.round1TradesPerDraft,
      players: s.summary.filter(x => x.drafted).map(x => [id(x.i), short(x.drafted), short(x.mean), x.p10, x.p50, x.p90, short(x.r1), x.teams.map(([t, c]) => [t, short(c)]), short(x.entered), x.went]),
      first: Object.fromEntries(Object.entries(s.firstPick).map(([t, m]) => [t, Object.entries(m).map(([i, c]) => [id(+i), c])])) }));
  } catch (e) { /* storage full or blocked: the result lasts until the app closes */ }
}

export function restoreSims(D) {
  if (shared.sims || shared.running) return;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'), at = id => { const i = D.index.get(id); if (i == null) throw new Error('another class'); return i; };
    if (s?.stamp !== stampOf(D)) return;
    const list = D.prospects.map((_, i) => ({ i, drafted: 0, mean: null, p10: null, p50: null, p90: null, r1: 0, teams: [] }));
    for (const [id, drafted, mean, p10, p50, p90, r1, teams, entered, went] of s.players) Object.assign(list[at(id)], { drafted, mean, p10, p50, p90, r1, teams, entered, went });
    shared.sims = { n: s.n, summary: list, firstPick: Object.fromEntries(Object.entries(s.first).map(([t, m]) => [t, Object.fromEntries(m.map(([id, c]) => [at(id), c]))])),
      round1TradesPerDraft: s.r1, allDeclare: s.allDeclare, trades: s.trades, day: s.day, calls: D.calls };
  } catch (e) { /* damaged or from another class: run them again */ }
}
