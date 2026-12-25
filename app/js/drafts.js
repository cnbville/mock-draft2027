// Your mock drafts on this computer (IndexedDB 'md27-drafts'), written by views/draft.js and packed by draft-save.js. Three stores with the
// draft's id as key: 'list' is one short row per draft, 'drafts' the draft itself, 'why' what each team weighed at each pick ([id, pick]).
// Without storage (a private window) the draft room works as ever, it just can't remember.

export const KEEP = 25;      // the oldest ones make room

let opening = null;
function open() {
  opening ??= new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('No IndexedDB'));
    const req = indexedDB.open('md27-drafts', 1);
    req.onupgradeneeded = () => { for (const s of ['list', 'drafts', 'why']) req.result.createObjectStore(s); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
  opening.catch(() => { opening = null; });
  return opening;
}

// One transaction over the stores named. work(store, ...) gives a request, or nothing; the promise has its result.
async function run(mode, names, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(names, mode), req = work(...names.map(n => tx.objectStore(n)));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
const picksOf = id => IDBKeyRange.bound([id, 0], [id, 999]);
const drop = (id, list, drafts, why) => { list.delete(id); drafts.delete(id); why.delete(picksOf(id)); };

export const drafts = {
  // The short rows, the last one you worked on first.
  async list() {
    try { return (await run('readonly', ['list'], s => s.getAll())).sort((a, b) => b.changed - a.changed); } catch (e) { return []; }
  },
  // row: { id, changed, ... }. why: [[pick, text], ...], only the ones that are new.
  save: (row, draft, why) => run('readwrite', ['list', 'drafts', 'why'], (list, all, reasons) => {
    list.put(row, row.id);
    all.put(draft, row.id);
    for (const [k, text] of why) if (text) reasons.put(text, [row.id, k]);
    const keys = list.getAll();
    keys.onsuccess = () => { for (const old of keys.result.sort((a, b) => b.changed - a.changed).slice(KEEP)) if (old.id !== row.id) drop(old.id, list, all, reasons); };
  }),
  // { draft, reasons } or null
  async get(id) {
    const [draft, keys, texts] = await Promise.all([run('readonly', ['drafts'], s => s.get(id)), run('readonly', ['why'], s => s.getAllKeys(picksOf(id))), run('readonly', ['why'], s => s.getAll(picksOf(id)))]);
    const reasons = [];
    keys.forEach(([, k], n) => { reasons[k] = texts[n]; });
    return draft ? { draft, reasons: Array.from(reasons) } : null;
  },
  remove: id => run('readwrite', ['list', 'drafts', 'why'], (...s) => { drop(id, ...s); }),
};
