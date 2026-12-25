// Where every NFL player was drafted and what became of him: app/data/past-drafts.json (pipeline/draft_history.py), joined to the players in
// the PFF files. Loaded when a page first asks for it.
//
//   loadDrafts()     {first, read, picks, of(p), person(p)}. Works without the PFF files too: then no pick has an id. null when it can't be read
//     picks          [{year, round, no, team, id, name, pos, college, games, starts, bowls, allpro, value, last}], earliest first.
//                    no is 0 in the supplemental draft; id is his PFF id, or 0 when he is not in the files; pos is PFF's when he is
//     of(p)          his pick, 'none' when he went undrafted, null when he never reached the NFL or it is not known
//     person(p)      {born, height, weight, photo} or null
//   join(data, index)          the same from the two files (pure, tests/tracker.test.js)
//   fits(k, want)              the "Drafted" filter. want: a value of DRAFTED, '' for all
//   pickText(k)                'Round 1, No. 2'
//   collegeGrades(T, picks)    Map of PFF id -> his grade in his last college season, on the side of the ball he played most
import { norm } from './names.js';
import { loadTracker, leaders } from './tracker.js';

const KEYS = ['year', 'round', 'no', 'team', 'id', 'name', 'pos', 'college', 'games', 'starts', 'bowls', 'allpro', 'value', 'last'];
export const DRAFTED = [['', 'All'], ['any', 'Drafted'], ...[1, 2, 3, 4, 5, 6, 7].map(r => [String(r), `Round ${r}`]), ['none', 'Undrafted']];
const bare = s => norm(s).replace(/ (jr|sr|ii|iii|iv|v)$/, ''), surname = s => bare(s).split(' ').at(-1);

export function join(data, index) {
  const picks = data.picks.map(r => Object.fromEntries(KEYS.map((k, i) => [k, r[i]]))), byId = new Map(index.map(p => [p.id, p]));
  const mine = new Map(picks.filter(k => byId.has(k.id)).map(k => [k.id, k])), named = new Map();
  for (const p of index) if (!mine.has(p.id)) named.set(bare(p.name), [...named.get(bare(p.name)) ?? [], p]);
  // The few picks without PFF's id: by name, when he came into the NFL that year or left college the season before
  const open = new Set();
  for (const k of picks) {
    if (byId.has(k.id)) continue;
    const hit = (named.get(bare(k.name)) ?? []).filter(p => !mine.has(p.id) && (p.draft === k.year || p.pro[0] === k.year || Math.max(...p.fbs, ...p.fcs) === k.year - 1));
    k.id = hit.length === 1 ? hit[0].id : 0;
    if (k.id) mine.set(k.id, k); else open.add(`${k.year} ${surname(k.name)}`);
  }
  for (const [id, k] of mine) k.pos = byId.get(id).pos || k.pos;
  const person = p => {
    const [born, height, weight, espn] = data.people[p.id] ?? [];
    return data.people[p.id] ? { born, height, weight, photo: espn ? `https://a.espncdn.com/i/headshots/nfl/players/full/${espn}.png` : '' } : null;
  };
  // Undrafted is only said of someone the league's list knows, and not when a pick of his year with his last name found nobody
  const of = p => mine.get(p.id) ?? (p.pro.length && data.people[p.id] && !open.has(`${p.draft ?? p.pro[0]} ${surname(p.name)}`) ? 'none' : null);
  return { first: data.first, read: data.read, picks, of, person };
}

export const fits = (k, want) => !want || (want === 'none' ? k === 'none' : !!k && k !== 'none' && (want === 'any' || k.round === +want));
export const pickText = k => `Round ${k.round}, ${k.no ? `No. ${k.no}` : 'supplemental draft'}`;

let loading = null;
export function loadDrafts() {
  loading ??= (async () => {
    try {
      const [T, r] = await Promise.all([loadTracker(), fetch('data/past-drafts.json')]);
      return r.ok ? join(await r.json(), T?.index ?? []) : null;
    } catch (e) { console.error(e); return null; }
  })();
  return loading;
}

export async function collegeGrades(T, picks) {
  const last = new Map();
  for (const k of picks) {
    const p = T.byId.get(k.id), all = p ? [...p.fbs.map(season => ({ lg: 'fbs', season })), ...p.fcs.map(season => ({ lg: 'fcs', season }))].filter(s => s.season < k.year) : [];
    if (all.length) last.set(k.id, all.reduce((a, b) => (b.season > a.season ? b : a)));
  }
  const files = [...new Map([...last.values()].map(s => [`${s.lg}${s.season}`, s])).values()], out = new Map();
  const kicks = [['K', 'kick'], ['P', 'punt'], ['LS', 'st']].filter(([pos]) => picks.some(k => k.pos === pos)).map(([, g]) => g);      // they are on no side of the ball
  for (const rows of await Promise.all(['off', 'def', ...kicks].map(g => leaders(T, g, files)))) {
    for (const r of rows) {
      const s = last.get(r.id);
      if (s?.lg === r.lg && s.season === r.season && r.v.grade != null && (r.v.snaps ?? 0) > (out.get(r.id)?.snaps ?? -1)) out.set(r.id, r.v);
    }
  }
  return new Map([...out].map(([id, v]) => [id, v.grade]));
}
