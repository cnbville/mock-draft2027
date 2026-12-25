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
  // row: { id, changed, ... }. why(k): what each team weighed from pick k on, [[pick, text], ...]; from: the first pick that is new.
  // was: `changed` of the draft as this window last saved or opened it. When another window has gone on with it since, theirs stays as it is
  // and this one becomes a draft of its own. Gives the id it was saved under.
  async save(row, draft, why, from, was) {
    let id = row.id;
    await run('readwrite', ['list', 'drafts', 'why'], (list, all, reasons) => {
      const had = list.get(id);
      had.onsuccess = () => {
        if (had.result && had.result.changed !== was) id = row.changed;
        list.put({ ...row, id }, id);
        all.put(draft, id);
        for (const [k, text] of why(id === row.id ? from : 0)) if (text) reasons.put(text, [id, k]);
        const rows = list.getAll();
        rows.onsuccess = () => { for (const old of rows.result.sort((a, b) => b.changed - a.changed).slice(KEEP)) if (old.id !== id) drop(old.id, list, all, reasons); };
      };
    });
    return id;
  },
  // { draft, reasons, changed } or null
  async get(id) {
    const [row, draft, keys, texts] = await Promise.all([run('readonly', ['list'], s => s.get(id)), run('readonly', ['drafts'], s => s.get(id)),
      run('readonly', ['why'], s => s.getAllKeys(picksOf(id))), run('readonly', ['why'], s => s.getAll(picksOf(id)))]);
    const reasons = [];
    keys.forEach(([, k], n) => { reasons[k] = texts[n]; });
    return draft ? { draft, reasons: Array.from(reasons), changed: row?.changed } : null;
  },
  remove: id => run('readwrite', ['list', 'drafts', 'why'], (...s) => { drop(id, ...s); }),
};
