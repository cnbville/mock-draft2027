// A ranking someone pasted (from a website, a spreadsheet, notes) turned into players of the 2027 class. Pure, tested in tests/paste.test.js.
//
//   readRanking(text, prospects, staying) -> {
//     players   [prospect], in the order of the list. When everybody has a rank in front of him, that rank decides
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
  + 'qb rb wr te ot iol og c edge dt dl de lb cb s db k p ls the and of my your previous ranking last week change trend new up down fr so jr sr rs freshman sophomore junior senior redshirt '
  + 'quarterback running back wide receiver tight end offensive tackle guard center defensive lineman interior edge rusher linebacker cornerback corner safety kicker punter').split(' '));
const NUMBER = /^\d{1,3}$/;
// Words of a sentence about somebody. Two names of a list have none between them, only numbers, positions and schools
const BETWEEN = new Set(('an is was are were be been has have had he his him she they their it its in on at to for with by as but than that this who which when while if not can could will would may more most best better '
  + 'over like behind ahead then vs versus').split(' ')), SAYS = new Set([...BETWEEN, 'a', 'the', 'from', 'and', 'of']);

export function readRanking(text, prospects, staying = []) {
  const byName = new Map(), byLast = new Map(), put = (m, k, p) => { if (m.has(k)) m.get(k).push(p); else m.set(k, [p]); };
  for (const p of prospects) {
    const full = words(p.name), short = bare(full);
    put(byName, short.join(' '), p);
    if (short.length !== full.length) put(byName, full.join(' '), p);
    put(byLast, short.at(-1), { p, first: short[0], n: short.length });
  }
  const longest = Math.max(2, ...[...byName.keys()].map(n => n.split(' ').length)), home = new Set(staying.map(p => bare(words(p.name)).join(' '))), schools = new Set(prospects.map(p => words(p.school).join(' ')));
  // Two players of one name: the one whose school or position stands in the line, else the better ranked one
  const best = (same, line) => same.slice().sort((a, b) => fit(b, line) - fit(a, line) || a.board_rank - b.board_rank)[0];
  const fit = (p, line) => (words(p.school).every(w => line.includes(w)) ? 2 : 0) + (line.includes(p.group.toLowerCase()) ? 1 : 0);

  // Every line: who it names, each with the number in front of him, and whether it is a sentence about somebody. A number that stands alone
  // belongs to the next name.
  const lines = [];
  let alone = NaN;
  for (const raw of String(text).split(/\r?\n/)) {
    const w = words(raw), start = raw.match(/^\W*(\d{1,3})(?![\d'"])\W*(\S?)/), hits = [];
    if (!w.length) continue;
    if (w.length === 1 && NUMBER.test(w[0])) { alone = +w[0]; continue; }
    let rank = start && (w.length < 9 || !/[a-z]/.test(start[2])) ? +start[1] : NaN;
    for (let i = 0, from = 0; i < w.length; i++) {
      for (let n = Math.min(longest, w.length - i); n >= 2; n--) {
        const same = byName.get(w.slice(i, i + n).join(' '));
        if (!same) continue;
        const gap = w.slice(from, i), own = NUMBER.test(gap.at(-1)) ? +gap.at(-1) : gap.filter(x => NUMBER.test(x)).length === 1 ? +gap.find(x => NUMBER.test(x)) : NaN;
        hits.push({ p: best(same, w), rank: own, said: hits.length > 0 && (hits.at(-1).said || gap.some(x => BETWEEN.has(x))) });
        i += n - 1; from = i + 1;
        break;
      }
    }
    if (!hits.length) { const p = lastFirst(raw, w); if (p) hits.push({ p, rank }); }
    let slip = null;
    if (!hits.length && !/^\W*tier\b/i.test(raw)) { const p = guess(w); if (p) { hits.push({ p, rank }); slip = p; } }
    if (hits.length && !(rank > 0)) { rank = alone; alone = NaN; }
    if (hits.length && rank > 0) hits[0].rank = rank;
    lines.push({ raw, w, hits, slip, ranked: rank > 0, talk: !(rank > 0) && w.length > 8 && w.filter(x => SAYS.has(x)).length > 2 });
  }
  // Text under the names talks about other players too, so it doesn't count when enough lines are names and little else
  const named = lines.filter(l => l.hits.length), clear = named.filter(l => !l.talk).length, plain = clear > 2 && clear * 3 >= named.length;
  const ranked = named.filter(l => l.ranked).length, all = ranked > 2 && ranked * 2 >= named.length;

  const got = [], tiers = {}, guesses = [], missed = [], seen = new Set();
  let tier = '';
  for (const { raw, w, hits, slip, ranked: at, talk } of lines) {
    if (talk && plain) continue;
    if (hits.length && /^\W*tier\b/i.test(raw)) tier = raw.trim().replace(/^[^\w]+/, '').split(/[:\t–—]| - /)[0].slice(0, 40);      // "Tier 1: Jeremiah Smith, Arch Manning"
    if (!hits.length) {
      if (/^\W*tier\b/i.test(raw)) tier = raw.trim().replace(/^[^\w]+|[^\w)]+$/g, '').slice(0, 40);
      else if (!talk && (at || !all) && unknown(w)) missed.push({ text: nameIn(raw), staying: [...home].some(n => ` ${w.join(' ')} `.includes(` ${n} `)) });
      continue;
    }
    if (slip && !seen.has(slip.id)) guesses.push({ text: nameIn(raw), p: slip });
    for (const { p, rank, said } of hits) {
      if (seen.has(p.id) || (said && (at || named.length > 2))) continue;      // "1. Jeremiah Smith, WR: a better receiver than ..." ranks one player and names others
      seen.add(p.id);
      if (tier) { tiers[p.id] = tier; tier = ''; }
      got.push({ p, rank });
    }
  }
  // Numbers in front of the names decide, unless they are grades or the like: those don't run from 1
  const ranks = got.map(x => x.rank);
  if (got.length > 2 && ranks.every(r => r > 0) && new Set(ranks).size === got.length && Math.max(...ranks) <= 2 * got.length + 10) got.sort((a, b) => a.rank - b.rank);
  return { players: got.map(x => x.p), tiers, guesses, missed };

  // Two words or more that are no column, no school and no short form of a name in the class ("J. Smith")
  function unknown(w) {
    const rest = w.filter(x => !PLAIN.has(x) && !/^\d/.test(x));
    return rest.length >= 2 && !schools.has(rest.join(' ')) && !(rest.length === 2 && rest[0].length === 1 && byLast.has(rest[1]));
  }

  // "Smith, Jeremiah" and "Holmes Jr., A.J."
  function lastFirst(raw, line) {
    const cells = raw.split(/[,\t|;]/).map(c => words(c).filter(x => !NUMBER.test(x)));
    for (let k = 0; k + 1 < cells.length; k++) {
      for (let n = Math.min(2, cells[k + 1].length); n; n--) {
        const same = cells[k].length && byName.get([...cells[k + 1].slice(0, n), ...bare(['', ...cells[k]]).filter(Boolean)].join(' '));
        if (same) return best(same, line);
      }
    }
    return null;
  }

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
