// A ranking someone pasted (from a website, a spreadsheet, notes) turned into players of the 2027 class. Pure, tested in tests/paste.test.js.
//
//   readRanking(text, prospects, staying) -> {
//     players   [prospect], in the order of the list. When every line starts with its rank, that rank decides
//     tiers     {prospect id: 'Tier 2'}, from lines such as "Tier 2: starters" above a player
//     guesses   [{text, p}], names spelled a little differently from the class list
//     missed    [{text, staying}], lines that name nobody in the class; staying: he plays on in college
//   }
import { words } from './names.js';
import { oneOff } from './tracker.js';

const SUFFIX = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v']);
const bare = w => (w.length > 2 && SUFFIX.has(w.at(-1)) ? w.slice(0, -1) : w);
// Words of a heading or of the columns next to a name. A line of nothing else names nobody
const PLAIN = new Set(('rank rk no number player players name names pos position school college team grade tier overall notes note height weight ht wt class year round pick board big top prospects prospect 2027 nfl draft '
  + 'qb rb wr te ot iol og c edge dt dl de lb cb s db k p ls the and of my your').split(' '));

export function readRanking(text, prospects, staying = []) {
  const byName = new Map(), byLast = new Map(), put = (m, k, p) => { if (m.has(k)) m.get(k).push(p); else m.set(k, [p]); };
  for (const p of prospects) {
    const full = words(p.name), short = bare(full);
    put(byName, short.join(' '), p);
    if (short.length !== full.length) put(byName, full.join(' '), p);
    put(byLast, short.at(-1), { p, first: short[0], n: short.length });
  }
  const longest = Math.max(2, ...[...byName.keys()].map(n => n.split(' ').length)), home = new Set(staying.map(p => bare(words(p.name)).join(' ')));
  // Two players of one name: the one whose school or position stands in the line, else the better ranked one
  const best = (same, line) => same.slice().sort((a, b) => fit(b, line) - fit(a, line) || a.board_rank - b.board_rank)[0];
  const fit = (p, line) => (words(p.school).every(w => line.includes(w)) ? 2 : 0) + (line.includes(p.group.toLowerCase()) ? 1 : 0);

  const got = [], tiers = {}, guesses = [], missed = [], seen = new Set();
  let tier = '';
  for (const raw of String(text).split(/\r?\n/)) {
    const w = words(raw), rank = +(raw.match(/^\W*(\d{1,3})(?![\d'"])/)?.[1] ?? NaN), hits = [];
    if (!w.length) continue;
    for (let i = 0; i < w.length; i++) {
      for (let n = Math.min(longest, w.length - i); n >= 2; n--) {
        const same = byName.get(w.slice(i, i + n).join(' '));
        if (same) { hits.push(best(same, w)); i += n - 1; break; }
      }
    }
    // "Smith, Jeremiah"
    if (!hits.length) for (let i = 0; i + 1 < w.length && !hits.length; i++) { const same = byName.get(`${w[i + 1]} ${w[i]}`); if (same) hits.push(best(same, w)); }
    if (!hits.length) {
      if (/^\W*tier\b/i.test(raw)) { tier = raw.trim().replace(/^[^\w]+|[^\w)]+$/g, '').slice(0, 40); continue; }
      const p = guess(w);
      if (p) { hits.push(p); if (!seen.has(p.id)) guesses.push({ text: nameIn(raw), p }); }
      else if (w.filter(x => !PLAIN.has(x) && !/^\d/.test(x)).length >= 2) missed.push({ text: nameIn(raw), staying: [...home].some(n => ` ${w.join(' ')} `.includes(` ${n} `)) });
    }
    for (const p of hits) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      if (tier) { tiers[p.id] = tier; tier = ''; }
      got.push({ p, rank: hits.length === 1 ? rank : NaN });
    }
  }
  if (got.length > 2 && got.every(x => x.rank > 0) && new Set(got.map(x => x.rank)).size === got.length) got.sort((a, b) => a.rank - b.rank);
  return { players: got.map(x => x.p), tiers, guesses, missed };

  // One letter off, or the short form of a first name (Cam for Cameron). Only when that points to one player
  function guess(line) {
    const hits = new Set();
    for (let i = 1; i < line.length; i++) {
      for (const { p, first } of byLast.get(line[i]) ?? []) {
        const said = line[i - 1];
        if (said.length > 1 && (oneOff(said, first) || said.startsWith(first) || first.startsWith(said))) hits.add(p);
      }
    }
    if (!hits.size) for (const [last, list] of byLast) if (last.length > 4) for (const { p, first } of list) if (line.some((x, i) => i && x !== last && oneOff(x, last) && line[i - 1] === first)) hits.add(p);
    const list = [...hits], there = list.filter(p => fit(p, line) >= 2);
    return list.length === 1 ? list[0] : there.length === 1 ? there[0] : null;
  }
}

// The part of a line that is most likely the name, for the messages
function nameIn(raw) {
  const cells = raw.split(/\t|\||,| {2,}| [-–—] /).map(s => s.replace(/^[\s\d.)#:"']+/, '').replace(/["'\s]+$/, '')).filter(s => /[a-z]{2}/i.test(s) && !PLAIN.has(s.toLowerCase()));
  return (cells[0] ?? raw.trim()).split(/\s+/).slice(0, 5).join(' ');
}
