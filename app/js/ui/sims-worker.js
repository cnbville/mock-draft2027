// One of the web workers behind ui/sims-run.js. In: { data } once, then { n, seed } for each part of the run. Out: { tally } for each part,
// or { error }.
import './compat.js';
import { runDrafts } from '../draft.js';

let data = null;
self.onmessage = e => {
  if (e.data.data) { data = e.data.data; return; }
  try { self.postMessage({ tally: runDrafts({ ...data, ...e.data }) }); } catch (err) { self.postMessage({ error: String(err?.message ?? err) }); }
};
