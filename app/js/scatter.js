// Two stats against each other, one dot per row: the numbers behind the chart in Search by stats (ui/scatter.js). Pure, tests/scatter.test.js.
//
//   nice(v)                   the next round step from v up: 1, 2 or 5 times a power of ten
//   axis(values, about)       {lo, hi, ticks, step}: round numbers around all values, about so many of them
//   middle(values)            the median
//   standouts(dots, n)        the dots worth a name, best first: far ahead of the others in both stats together.
//                             dots: [{x, y, on}], lowX/lowY when the small number is the good one. The marked ones (on) come first
//   spots(dots)               [{x, y, on, dots}]: one spot per pair of numbers, since whole-number stats put many players on the same one. The marked
//                             players of a spot come first, and it is a marked one with only one of them
//   place(wanted, box)        where the names go: [{dot, x, y, end}]. A name that would cover another name or leave the box is left out
export const nice = v => { const p = 10 ** Math.floor(Math.log10(v || 1)), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };

export function axis(values, about = 5) {
  const least = Math.min(...values), most = Math.max(...values), span = most - least || Math.abs(most) || 1, step = nice(span / about);
  const lo = Math.floor(least / step + 1e-9), hi = Math.max(lo + 1, Math.ceil(most / step - 1e-9)), at = k => +(k * step).toFixed(9);
  return { lo: at(lo), hi: at(hi), step, ticks: Array.from({ length: hi - lo + 1 }, (_, k) => at(lo + k)) };
}

export function middle(values) {
  const s = [...values].sort((a, b) => a - b), n = s.length;
  return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null;
}

// How far ahead of the middle, in units of the usual distance from it
function ahead(values, low) {
  const m = middle(values), usual = middle(values.map(v => Math.abs(v - m))) || 1;
  return v => (low ? m - v : v - m) / usual;
}
export function standouts(dots, n, { lowX = false, lowY = false } = {}) {
  if (!dots.length) return [];
  const x = ahead(dots.map(d => d.x), lowX), y = ahead(dots.map(d => d.y), lowY), score = d => x(d.x) + y(d.y);
  const best = dots.map(d => [d, score(d)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([d]) => d), on = best.filter(d => d.on).slice(0, Math.ceil(n * 0.6));
  return [...on, ...best.filter(d => !on.includes(d))].slice(0, n);
}

export function spots(dots) {
  const at = new Map();
  for (const d of dots) { const k = `${d.x}|${d.y}`; if (at.has(k)) at.get(k).push(d); else at.set(k, [d]); }
  return [...at.values()].map(list => ({ x: list[0].x, y: list[0].y, on: list.some(d => d.on), dots: [...list.filter(d => d.on), ...list.filter(d => !d.on)] }));
}

// wanted: [{x, y, text, on}] in pixels, the most important first. A letter is up to 6.7 pixels wide at this size, and 7.1 in the bold of a marked name
const LETTER = 6.7, BOLD = 7.1, HIGH = 14, GAP = 9;
export function place(wanted, { left, right, top, bottom }) {
  const out = [], boxes = [], hits = b => b.x0 < left || b.x1 > right || b.y0 < top || b.y1 > bottom || boxes.some(a => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1);
  for (const dot of wanted) {
    const w = dot.text.length * (dot.on ? BOLD : LETTER), at = [[GAP, 0, 'start'], [-GAP, 0, 'end'], [0, -GAP - 3, 'middle'], [0, GAP + 5, 'middle']];
    for (const [dx, dy, end] of at) {
      const x = dot.x + dx, y = dot.y + dy, x0 = end === 'start' ? x : end === 'end' ? x - w : x - w / 2, b = { x0, x1: x0 + w, y0: y - HIGH / 2, y1: y + HIGH / 2 };
      if (hits(b)) continue;
      boxes.push(b); out.push({ dot, x, y: y + 4, end });
      break;
    }
  }
  return out;
}
