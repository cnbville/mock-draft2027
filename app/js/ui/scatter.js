// The chart of Search by stats: every row of the table as a dot, one stat across and one up. The numbers behind it are ../scatter.js.
//
//   drawScatter(el, { rows, x, y, change, mark, marked, name, about, open })
//     rows      in the order of the table. Past MOST they are cut, and the chart says so
//     x, y      {name, dec, low, of(r)}: a stat, its decimals, is a small number the good one, and its value in a row
//     change    the values are changes: a plus sign, and "change" on the axes
//     mark(r)   is he one of the marked ones, who are called `marked` ('' for nobody)
//     name(r), about(r), open(r)   his name, the line under it, and a click on his dot
// Marked players are blue and drawn on top, the others grey. The table has the same numbers for whoever can't use the chart.
import { h } from './dom.js';
import { num, int } from './fmt.js';
import { axis, middle, standouts, spots, place } from '../scatter.js';

const MOST = 1500, NEAR = 26, L = 50, R = 16, TOP = 30, LOW = 46, NAMED = 4;
const size = (n, on) => (on ? 5 : 4) * Math.min(3, Math.cbrt(n));      // a spot with more players on it is bigger

export function drawScatter(el, { rows, x, y, change = false, mark, marked = '', name, about, open }) {
  const all = rows.slice(0, MOST).map(r => ({ r, x: x.of(r), y: y.of(r), on: mark(r) })), dots = all.filter(d => d.x != null && d.y != null), gone = all.length - dots.length;
  if (dots.length < 3) { el.innerHTML = String(h`<p class="muted">Fewer than three players have both numbers. Pick another stat or loosen a filter.</p>`); return; }
  const W = Math.max(280, el.clientWidth), small = W < 560, H = small ? 440 : 580;
  const X = axis(dots.map(d => d.x), small ? 4 : 8), Y = axis(dots.map(d => d.y), 6), px = v => L + (W - L - R) * (v - X.lo) / (X.hi - X.lo), py = v => TOP + (H - TOP - LOW) * (1 - (v - Y.lo) / (Y.hi - Y.lo));
  const at = spots(dots);
  for (const s of at) { s.px = px(s.x); s.py = py(s.y); s.r = size(s.dots.length, s.on); }
  const dec = a => (a.step >= 1 ? 0 : a.step >= 0.1 ? 1 : 2), sign = v => (change && v > 0 ? '+' : ''), said = c => `${c.name}${change ? ', change' : ''}${c.low ? ' (less is better)' : ''}`;
  const alone = at.filter(s => s.dots.length === 1), names = place(standouts(alone, small ? 8 : 18, { lowX: x.low, lowY: y.low }).map(d => ({ d, x: d.px, y: d.py, on: d.on, text: name(d.dots[0].r) })), { left: L, right: W - R, top: TOP, bottom: H - LOW });
  const mx = px(middle(dots.map(d => d.x))), my = py(middle(dots.map(d => d.y))), on = dots.filter(d => d.on);
  el.innerHTML = String(h`<div class="sc-key">${marked ? h`<span><i class="on"></i>${marked} (${int(on.length)})</span>` : ''}<span><i></i>${marked ? 'Everybody else' : 'Everybody'} (${int(dots.length - on.length)})</span><span><i class="mid"></i>Middle: half of them on each side</span></div>
    <div class="sc-plot"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${said(y)} against ${said(x)}, ${int(dots.length)} dots. The table has the numbers.">
      ${Y.ticks.map(n => h`<line class="grid" x1="${L}" x2="${W - R}" y1="${py(n)}" y2="${py(n)}"/><text class="ax" x="${L - 8}" y="${py(n) + 4}" text-anchor="end">${sign(n)}${num(n, dec(Y))}</text>`)}
      ${X.ticks.map(n => h`<line class="grid" x1="${px(n)}" x2="${px(n)}" y1="${TOP}" y2="${H - LOW}"/><text class="ax" x="${px(n)}" y="${H - LOW + 17}" text-anchor="middle">${sign(n)}${num(n, dec(X))}</text>`)}
      <line class="mid" x1="${mx}" x2="${mx}" y1="${TOP}" y2="${H - LOW}"/><line class="mid" x1="${L}" x2="${W - R}" y1="${my}" y2="${my}"/>
      ${[...at.filter(s => !s.on), ...at.filter(s => s.on)].map(s => h`<circle class="${s.on ? 'on' : ''}" cx="${s.px.toFixed(1)}" cy="${s.py.toFixed(1)}" r="${s.r.toFixed(1)}"/>`)}
      ${names.map(t => h`<text class="who${t.dot.d.on ? ' on' : ''}" x="${t.x.toFixed(1)}" y="${t.y.toFixed(1)}" text-anchor="${t.end}">${t.dot.text}</text>`)}
      <circle class="hit" r="9" hidden/>
      <text class="axt" x="0" y="14">${said(y)}</text><text class="axt" x="${W - R}" y="${H - 6}" text-anchor="end">${said(x)}</text></svg><div class="cmp-tip" hidden></div></div>
    <p class="note">${rows.length > MOST ? `The first ${int(MOST)} of ${int(rows.length)} in the order of the table. ` : ''}${gone ? `${int(gone)} without one of the two numbers ${gone === 1 ? 'is' : 'are'} left out. ` : ''}${at.length < dots.length ? 'A bigger dot is several players with the same numbers. ' : ''}Click a dot to open the player.</p>`);
  const svg = el.querySelector('svg'), box = el.querySelector('.cmp-tip'), hit = el.querySelector('.hit');
  let now = null, touched;      // touched: whom a finger had shown before this tap. A first tap shows him, a second one opens him
  const under = e => {
    const b = svg.getBoundingClientRect(), k = W / b.width, ex = (e.clientX - b.left) * k, ey = (e.clientY - b.top) * k;
    let best = null, far = NEAR ** 2;
    for (const s of at) { const n = (s.px - ex) ** 2 + (s.py - ey) ** 2 - (s.on ? 9 : 0); if (n < far) { far = n; best = s; } }
    return best;
  };
  const show = d => {
    if (d === now) return;
    now = d;
    hit.toggleAttribute('hidden', !d); box.hidden = !d; svg.style.cursor = d ? 'pointer' : '';
    if (!d) return;
    const [first, ...rest] = d.dots;
    hit.setAttribute('cx', d.px); hit.setAttribute('cy', d.py); hit.setAttribute('r', d.r + 4);
    box.innerHTML = String(h`<b>${name(first.r)}</b><small>${about(first.r)}</small>${[[y, d.y], [x, d.x]].map(([c, v]) => h`<span>${sign(v)}${num(v, c.dec)}<small>${c.name}</small></span>`)}${rest.length ? h`<small class="sc-more">${rest.length === 1 ? 'The same numbers' : `${int(rest.length)} more with the same numbers`}: ${rest.slice(0, NAMED).map(x => name(x.r)).join(', ')}${rest.length > NAMED ? ' …' : ''}</small>` : ''}`);
    const w = box.offsetWidth, t = box.offsetHeight, left = d.px + 16 + w > W ? Math.max(0, d.px - 16 - w) : d.px + 16;
    box.style.transform = `translate(${left}px,${Math.min(H - t, Math.max(0, d.py - t / 2))}px)`;
  };
  svg.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') show(under(e)); });
  svg.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') show(null); });
  svg.addEventListener('pointerdown', e => { touched = e.pointerType === 'touch' ? now : undefined; });
  svg.addEventListener('click', e => { const d = under(e); if (d && (touched === undefined || d === touched)) open(d.dots[0].r); else show(d); });
}
