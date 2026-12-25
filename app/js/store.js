// Your board, notes, grades, combine entries, standings edits, saved searches and own calls. Saved in this browser, and exportable to a file. The Player Tracker
// app also keeps a copy on disk, used when the page's own storage is empty or damaged.
import { tracker } from './platform.js';

const KEY = 'mockdraft2027.v1';

const empty = () => ({ board: [], tiers: {}, notes: {}, pffNotes: {}, noteOf: {}, grades: {}, combine: {}, reports: {}, flags: {}, standings: {}, settings: {}, follow: [], searches: [], calls: {}, away: [], names: {} });

// Saved data in the shape the pages count on. A part that isn't what it should be starts empty; damaged() names those parts.
const isMap = x => x != null && typeof x === 'object' && !Array.isArray(x);
const damaged = d => Object.entries(empty()).filter(([k, v]) => d[k] != null && (Array.isArray(v) ? !Array.isArray(d[k]) : !isMap(d[k]))).map(([k]) => k);
function clean(d) {
  const out = empty(), bad = new Set(damaged(d)), ids = a => [...new Set(a.map(Number).filter(Number.isInteger))];
  for (const k of Object.keys(out)) if (d[k] != null && !bad.has(k)) out[k] = d[k];
  out.board = ids(out.board);
  out.follow = ids(out.follow);
  out.away = out.away.filter(x => isMap(x) && Number.isInteger(x.id));
  out.noteOf = Object.fromEntries(Object.entries(out.noteOf).filter(x => x.map(Number).every(Number.isInteger)));
  out.searches = out.searches.filter(x => isMap(x) && typeof x.name === 'string' && typeof x.tab === 'string' && isMap(x.with));
  return out;
}
// Tiers without a name of their own count up from the top of the board, also when a new one starts between two others.
function numberTiers() {
  let n = 0;
  for (const id of data.board) if (data.tiers[id]) { n++; if (/^Tier \d+$/.test(data.tiers[id])) data.tiers[id] = `Tier ${n}`; }
}

let data = load();
let players = null;   // the class on screen: Map of id -> prospect
let pffOf = new Map(), classOf = new Map();   // with the tracker's data: prospect id -> PFF id, and back

// Notes on players of the tracker stand under their PFF id. One in the class has a single note, that of his notebook, and a copy here. noteOf keeps
// who is who (prospect id -> PFF id), so both stay the same after he left the class, and a player you noted earlier brings his note along into it.
const filled = t => String(t ?? '').trim() !== '';
const copyNote = (id, text) => { if (filled(text)) data.pffNotes[id] = text; else delete data.pffNotes[id]; };
function joinNotes() {
  const before = JSON.stringify([data.notes, data.pffNotes, data.noteOf]);
  for (const [p, id] of pffOf) {
    const was = data.noteOf[p];
    if (was && was !== id && data.pffNotes[was] === data.notes[p]) delete data.pffNotes[was];      // an update found out that he is somebody else
    if (data.notes[p] != null) copyNote(id, data.notes[p]); else if (filled(data.pffNotes[id])) data.notes[p] = data.pffNotes[id];
    if (data.notes[p] != null) data.noteOf[p] = id;
  }
  if (JSON.stringify([data.notes, data.pffNotes, data.noteOf]) !== before) save();
}

// The class can change with every data update. A player on your board who isn't in it steps aside, with the place he had,
// and comes back to it when he returns. His tier, notes and grades stay.
function sync() {
  if (!players) return;
  const gone = data.board.map((id, at) => ({ id, at, name: data.names[id] })).filter(x => !players.has(x.id));
  const back = data.away.filter(x => players.has(x.id) && !data.board.includes(x.id)).sort((a, b) => a.at - b.at);
  data.board = data.board.filter(id => players.has(id));
  data.away = [...data.away.filter(x => !players.has(x.id)), ...gone];
  for (const x of back) data.board.splice(Math.min(x.at, data.board.length), 0, x.id);
  for (const id of data.board) data.names[id] = players.get(id).name;
  numberTiers();
  if (gone.length || back.length) save();
}

function load() {
  for (const copy of [() => localStorage.getItem(KEY), () => tracker?.board]) {
    try {
      const raw = copy();
      if (raw) return clean(JSON.parse(raw));
    } catch (e) { /* private window, blocked storage or a damaged copy: the next one, or start empty */ }
  }
  return empty();
}

const tell = () => globalThis.document?.dispatchEvent(new CustomEvent('md:board'));      // everything may be another: the open pages, your calls and the draft order follow
let copying = 0;
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage blocked */ }
  if (!tracker) return;
  clearTimeout(copying);
  copying = setTimeout(() => tracker.call('board', { text: JSON.stringify(data) }).catch(console.error), 500);
}

// Another window or tab saved something: its copy is the newest one, and what is saved here next must not undo it. The pages hold on to the object
globalThis.addEventListener?.('storage', e => {
  if (e.key !== KEY || !e.newValue) return;
  let d;
  try { d = clean(JSON.parse(e.newValue)); } catch (err) { return; }
  for (const k of Object.keys(data)) delete data[k];
  Object.assign(data, d);
  tell();
});

export const store = {
  get: () => data,
  setClass(byId) { players = byId; sync(); },
  setLinks(links) { pffOf = new Map(Object.entries(links).map(([p, id]) => [+p, +id])); classOf = new Map([...pffOf].map(([p, id]) => [id, p])); joinNotes(); },
  onBoard: id => data.board.includes(id),
  add(id) { if (!data.board.includes(id)) data.board.push(id); if (players?.has(id)) data.names[id] = players.get(id).name; save(); },
  remove(id) { data.board = data.board.filter(x => x !== id); delete data.tiers[id]; numberTiers(); save(); },
  move(id, to) {
    const b = data.board.filter(x => x !== id);
    b.splice(Math.max(0, Math.min(b.length, to)), 0, id);
    data.board = b; numberTiers(); save();
  },
  // A whole new order. tiers: {id: name} takes the place of the ones you had; without it they stay
  setOrder(ids, tiers = null) {
    data.board = [...new Set(ids)];
    data.tiers = tiers ? { ...tiers } : Object.fromEntries(Object.entries(data.tiers).filter(([id]) => data.board.includes(+id)));
    for (const id of data.board) if (players?.has(id)) data.names[id] = players.get(id).name;
    numberTiers(); save();
  },
  setTier(id, tier) { if (tier) data.tiers[id] = tier; else delete data.tiers[id]; numberTiers(); save(); },
  setNote(id, text) {
    const pff = pffOf.get(+id) ?? data.noteOf[id];
    data.notes[id] = text;
    if (pff) { data.noteOf[id] = pff; copyNote(pff, text); }
    save();
  },
  // The same for anybody in the tracker, by PFF id
  noteOn: id => String(data.pffNotes[id] ?? '').trim(),
  setNoteOn(id, text) {
    const p = classOf.get(id) ?? Object.keys(data.noteOf).find(k => data.noteOf[k] === id);
    if (p != null) store.setNote(p, text); else { copyNote(id, text); save(); }
  },
  noted: () => new Set(Object.keys(data.pffNotes).map(Number)),
  noteCount: () => Object.keys(data.pffNotes).length + Object.entries(data.notes).filter(([p, t]) => filled(t) && !data.noteOf[p]).length,
  setGrade(id, trait, v) { (data.grades[id] ??= {})[trait] = v; if (v === '' || v == null) delete data.grades[id][trait]; save(); },
  setCombine(id, test, v) { (data.combine[id] ??= {})[test] = v; if (v === '' || v == null) delete data.combine[id][test]; save(); },
  addReport(id, r) { (data.reports[id] ??= []).push(r); save(); },
  removeReport(id, i) { data.reports[id]?.splice(i, 1); save(); },
  setFlag(id, flag, on) { (data.flags[id] ??= {})[flag] = on; save(); },
  // Your standings for a team: { w, l, t, po } (any of them blank). null clears the team back to the fetched record.
  setStanding(t, entry) { if (entry) data.standings[t] = entry; else delete data.standings[t]; save(); },
  clearStandings() { data.standings = {}; save(); },
  // Players you follow in the tracker, by PFF id
  follows: id => data.follow.includes(id),
  toggleFollow(id) { data.follow = data.follow.includes(id) ? data.follow.filter(x => x !== id) : [id, ...data.follow]; save(); },
  setSearches(list) { data.searches = list; save(); },      // searches.js
  setCalls(calls) { data.calls = calls; save(); },          // calls.js
  setting(k, v) { if (v === undefined) return data.settings[k]; data.settings[k] = v; save(); },
  exportJSON: () => JSON.stringify({ app: 'mock-draft2027', saved: new Date().toISOString(), ...data }, null, 1),
  importJSON(text) {
    const d = JSON.parse(text);
    if (d?.app !== 'mock-draft2027') throw new Error('this file is not a board from this app.');
    const bad = damaged(d);                 // nothing on your board changes before the whole file has been looked at
    if (bad.length) throw new Error(`the file is damaged (${bad.join(', ')}). Your board is as it was.`);
    data = clean(d);
    sync();
    joinNotes();
    save();
    tell();
  },
  reset() { data = empty(); save(); tell(); },
};
