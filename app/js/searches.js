// Saved searches: the filters of Find a player and Search by stats under a name of your own. They are kept with your board (store.js), so
// Export and Import in My Board carry them. The row of buttons is ui/saved-searches.js. Pure, tests/searches.test.js.
//
//   snapshot(T, tab, state)    the filters as they are saved. The newest season is saved as that, so after the next update the search looks at the new one
//   restore(T, tab, filters)   the filters to put back, without what this version or these files don't know. null when nothing is left to search by
//   same(T, tab, state, filters, all)   are these the filters on screen? all: and is it the same table or chart too
//   nameFor(facts)             a name to start from, out of what the Excel file says about the filters: [[label, value]]
import { LGS } from './tracker.js';

export const NEWEST = 'newest';
const BLANK = {
  names: { q: '', list: '', pos: '', level: '', season: '', nth: '', school: '', conf: '', drafted: '', order: 'board' },
  stats: { group: '', slist: '', lgs: 'fbs', years: '', snth: '', spos: '', sschool: '', sconf: '', sdrafted: '', week: '', unit: 'all', conds: [], sort: '', dir: -1,
    view: '', cx: '', cy: '', cmark: 'class' },
};
export const TABS = Object.keys(BLANK);
const YEAR = { names: 'season', stats: 'years' };
const newest = (T, tab, f) => Math.max(...T.meta.seasons.filter(s => tab === 'names' || LGS[f.lgs]?.includes(s.lg)).map(s => s.season));
const cond = c => ({ key: c.key, op: c.op, value: c.value, ...(c.per ? { per: true } : {}), ...(c.when ? { when: c.when } : {}) });

export function snapshot(T, tab, state) {
  const out = {}, year = YEAR[tab];
  for (const k of Object.keys(BLANK[tab])) out[k] = k === 'conds' ? state.conds.filter(c => c.value !== '').map(cond) : state[k];
  if (+out[year] === newest(T, tab, out)) out[year] = NEWEST;
  if (tab === 'stats' && out.unit !== 'game') out.week = '';
  return out;
}

export function restore(T, tab, filters) {
  const out = structuredClone(BLANK[tab]), year = YEAR[tab];
  for (const k of Object.keys(out)) if (filters?.[k] != null && typeof filters[k] === typeof out[k]) out[k] = filters[k];
  if (tab === 'stats') {
    const g = T.meta.groups[out.group], keys = !g || !LGS[out.lgs] ? [] : out.unit === 'game' ? g.game : g.cols.map(c => c[0]);
    if (!keys.includes(out.sort)) return null;
    out.conds = (Array.isArray(out.conds) ? out.conds : []).filter(c => keys.includes(c?.key) && ['min', 'max'].includes(c.op)).map(cond);
    out.dir = out.dir > 0 ? 1 : -1;
    for (const k of ['cx', 'cy']) if (!keys.includes(out[k])) out[k] = '';
  }
  if (out[year] === NEWEST) out[year] = String(newest(T, tab, out));
  return out;
}

export function same(T, tab, state, filters, all = false) {
  const [a, b] = [snapshot(T, tab, state), filters].map(f => { const got = restore(T, tab, f); return JSON.stringify(got && (all ? got : { ...got, view: 0, cx: 0, cy: 0, cmark: 0 })); });
  return a === b && a !== 'null';
}

const LONG = 60, NOT = new Set(['Numbers', 'Order', 'Sorted by', 'View']);
export function nameFor(facts) {
  let name = '';
  for (const [label, v] of facts) {
    if (!v || NOT.has(label)) continue;
    for (const one of String(v).split('; ')) { const next = name ? `${name}, ${one}` : one; if (next.length > LONG && name) return name; name = next; }
  }
  return name || 'My search';
}
