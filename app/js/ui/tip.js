// The hover box that explains a stat. initTips() is called once by main.js and covers every screen.
//
// It works out what the pointer is over from HOSTS (a stat tile, a column, a table cell) and shows that stat's entry
// in ui/glossary.js. A screen only has to help when a label is not enough ("TD" can be passing or rushing): then it
// sets data-tip="key", and data-tip-name="Full name" for a tracker column.
//   Mouse: rest on the number or its label.   Keyboard: tab to a heading or tile. Esc hides the box.
//   Touch: tap it; inside a link or button, touch and hold.
import { h } from './dom.js';
import { find, EXPECTED, clean } from './glossary.js';

const own = el => [...(el?.childNodes ?? [])].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ');
// "Team rating +2.1 points a game" is about the words before the number; a chip without a number of its own is the label.
const fact = el => (el.querySelector('b') ? el.firstChild.textContent : el.textContent);
const first = sel => el => el.querySelector(sel)?.textContent;

// A cell means what its column heading says; a spanning or empty heading means nothing.
function heading(td) {
  const row = td.closest('table')?.tHead?.rows[0];
  return row?.cells[td.cellIndex];
}
const th = el => el.dataset.tip ?? el.textContent;

// [selector, the glossary key or label for that element, reach it with the keyboard?]
export const HOSTS = [
  ['.tk-cond select[data-f="key"]', el => `${el.dataset.group}.${el.value}`],
  ['[data-tip]', el => el.dataset.tip, true],
  ['.cmp-table .cmp-track', () => 'percentile'],
  ['.cmp-table tbody td', el => el.parentElement.querySelector('th')?.dataset.tip],
  ['thead th', th, true],
  ['td', el => { const x = heading(el); return x && el.colSpan === 1 ? th(x) : ''; }],
  ['.tiles > div', first('small'), true],
  ['.kpis > div', first('small'), true],
  ['.facts > .fact', fact, true],
  ['.meter', first('span'), true],
  ['.pl-trait', el => el.dataset.trait],
  ['.pl-test', first('span')],
  ['.cols > .col', own],
  ['.mine-cols > .col', own],
  ['.split .ranks > span', own],
  ['.split small', el => (/spots/.test(el.textContent) ? 'board.gap' : '')],
  ['.teamtile small', el => (/^Pick \d/.test(el.textContent) ? 'first pick' : '')],
  ['.sm-tc-head small', () => 'first pick'],
  ['.odds', () => 'outcomes'],
  ['.tk-c', first('small')],
  ['.tm-tile-facts > span', first('small')],
  ['.tm-tile-needs', () => 'needs'],
  ['.tm-dl > div', el => (/^(offense|defense)/i.test(el.querySelector('dt').textContent) ? el.querySelector('dt').textContent : '')],
  ['.sm-rng, .pl-range', () => 'mock range', true],
  ['.sm-row > .num', () => 'sim.avg'],
  ['.sm-team, .pl-team', () => 'sim.teams'],
  ['.tm-chance', () => 'sim.first'],
  ['.tm-need', () => 'team.need'],
  ['.dr-needm > div', () => 'team.need', true],
  ['.tm-lean', () => 'team.lean', true],
  ['.tm-dist-bars > span', () => 'team.slot'],
  ['.tm-dist-mean', () => 'average slot'],
  ['.tm-picks .tm-pk:not(.none)', () => 'team.pick', true],
  ['.tm-future .tm-pk', () => 'team.future', true],
  ['.ab-bar', () => 'auc', true],
  ['.ab-top > div', () => 'about.top100', true],
  ['.ab-set', () => 'about.set'],
  ['.olegend li, .obar i, .pl-defs > div, .ab-defs > div', el => el.dataset.outcome],
  ['.obar', () => 'outcomes'],
  ['.dr-poll > div', () => 'draft.poll'],
  ['.dr-scale', () => 'draft.scale', true],
  ['.dr-ledger .item', () => 'draft.points'],
  ['.src', el => ['published', 'computed', 'estimated'].find(k => el.classList.contains(k))],
  ['.flags > .flag', () => 'flags'],
  ['.tm-starter:not(.none)', () => 'team.starter'],
  ['.pl-comp', () => 'player.comp'],
  ['.sm-tc-p', () => 'sim.first'],
  ['.tm-tile-n, .tm-hero-num, .st-n', () => 'proj.'],
  ['.ranked > .onum, .hero-num, .sh-hero > .onum', () => 'consensus'],
  ['.st-name small', () => 'team.line'],
  ['.tm-tile-name small', () => 'record'],
  ['.dr-feed .n, .dr-allpicks .n', () => 'team.pick'],
  ['.dr-clock .ring', () => 'draft.clock'],
];
const ALL = HOSTS.map(x => x[0]).join(',');
const FOCUS = HOSTS.filter(x => x[2]).map(x => x[0]).join(',');
const LINK = 'a,button,input,select,textarea,label,[role="button"]';

// The stat an element belongs to: {host, entry, label}. entry is null when the glossary has nothing for the label.
export function statOf(el) {
  for (let host = el?.closest?.(ALL); host; host = host.parentElement?.closest(ALL)) {
    const rule = HOSTS.find(([sel]) => host.matches(sel));
    const key = rule[1](host);
    if (!key || EXPECTED.has(clean(key))) continue;
    const name = host.dataset.tipName ?? heading(host)?.dataset.tipName ?? host.closest('tbody tr')?.querySelector('th[data-tip-name]')?.dataset.tipName ?? host.selectedOptions?.[0]?.textContent;
    return { host, label: key, entry: find(key, name) };
  }
  return null;
}

// Browser tooltips (title="...") would open on top of this box. Inside a stat their text moves into the box.
function takeTitles(host) {
  for (const x of [host, ...host.querySelectorAll('[title]')]) {
    const t = x.getAttribute('title');
    if (!t) continue;
    x.dataset.tipMore = t;
    x.removeAttribute('title');
    if (!x.textContent.trim() && !x.hasAttribute('aria-label')) x.setAttribute('aria-label', t);
  }
  return (host.dataset.tipMore ?? host.querySelector('[data-tip-more]')?.dataset.tipMore ?? '').trim();
}

let box = null, shownFor = null, timer = 0, held = false;

function hide() {
  clearTimeout(timer);
  if (!shownFor) return;
  shownFor.removeAttribute('aria-describedby');
  shownFor = null;
  box.hidden = true;
}

function show(stat, x, y) {
  const { host, entry } = stat;
  if (!entry || host === shownFor) return;
  const more = takeTitles(host) || (heading(host)?.dataset.tipMore ?? '');
  hide();
  box.innerHTML = String(h`<b>${entry.title}</b>${more && more !== entry.title ? h`<p class="now">${more}</p>` : ''}<p>${entry.text}</p>${entry.src ? h`<small>${entry.src}</small>` : ''}`);
  // A dialog hides everything outside it from screen readers, so the box goes where the stat is.
  const layer = host.closest('.sheet,.bsheet') ?? document.body;
  if (box.parentElement !== layer) layer.append(box);
  box.hidden = false;
  host.setAttribute('aria-describedby', box.id);
  shownFor = host;
  const r = host.getBoundingClientRect(), b = box.getBoundingClientRect(), gap = 10, edge = 8;
  // Wide hosts (a trait row, a chart) open at the pointer, small ones over their middle.
  const mid = x != null && r.width > 260 ? x : r.left + r.width / 2;
  const top = r.height > 160 && y != null ? y - 14 : r.top, bottom = r.height > 160 && y != null ? y + 14 : r.bottom;
  const above = top - gap - b.height >= edge;
  // The sheet blurs what is behind it, which makes it the frame for fixed boxes inside it.
  box.style.left = '0px'; box.style.top = '0px';
  const o = box.getBoundingClientRect();
  const left = Math.max(edge, Math.min(innerWidth - b.width - edge, mid - b.width / 2));
  const want = above ? top - gap - b.height : Math.min(innerHeight - b.height - edge, bottom + gap);
  box.style.left = `${left - o.left}px`;
  box.style.top = `${Math.max(edge, want) - o.top}px`;
}

// Rows are covered by one big link, so look at everything under the pointer, not only the top element.
function statAt(x, y) {
  for (const el of document.elementsFromPoint(x, y)) {
    if (el === box || box.contains(el)) continue;
    const s = statOf(el);
    if (s?.entry) return s;
    if (el.matches('.sheet,.bsheet,.top,.tabbar')) return null; // what is behind a layer doesn't count
  }
  return null;
}

// Let the keyboard reach the stats that are not links or buttons already.
function reach(root) {
  const list = [...(root.matches?.(FOCUS) ? [root] : []), ...root.querySelectorAll(FOCUS)];
  for (const el of list) {
    if (el.hasAttribute('tabindex') || el.closest(LINK) || el.closest('[aria-hidden="true"]') || el.querySelector('button,a,input,select')) continue;
    if (statOf(el)?.host === el) el.tabIndex = 0;
  }
}

export function initTips() {
  if (box) return;
  box = document.createElement('div');
  box.id = 'tip'; box.className = 'tip'; box.setAttribute('role', 'tooltip'); box.hidden = true;
  document.body.append(box);

  let px = 0, py = 0, frame = 0;
  document.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || e.buttons) return;
    px = e.clientX; py = e.clientY;
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      const s = statAt(px, py);
      if (!s) return hide();
      if (s.host === shownFor) return;
      takeTitles(s.host);
      clearTimeout(timer);
      const go = () => { if (s.host.isConnected) show(s, px, py); };
      if (shownFor) go(); else timer = setTimeout(go, 180);
    });
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') hide(); });
  document.addEventListener('scroll', hide, { capture: true, passive: true });
  addEventListener('hashchange', hide);
  addEventListener('blur', hide);

  document.addEventListener('focusin', e => {
    if (!e.target.matches?.(':focus-visible')) return;
    const s = statOf(e.target);
    if (s?.entry && (e.target === s.host || s.host.matches('th,select'))) { clearTimeout(timer); show(s); } else hide();
  });
  document.addEventListener('focusout', e => { if (shownFor?.contains(e.target)) hide(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !shownFor) return;
    hide();
    e.stopPropagation(); // the first Esc closes the box, the next one the sheet under it
  }, true);

  // Touch: a tap explains a plain stat. On a link or button a tap keeps its job, and a half-second hold explains.
  let start = null;
  document.addEventListener('pointerdown', e => {
    hide();
    held = false;
    if (e.pointerType !== 'touch') return;
    start = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => {
      const s = start && statAt(start.x, start.y);
      if (s) { show(s, start.x, start.y); held = true; }
    }, 500);
  }, true);
  document.addEventListener('pointermove', e => {
    if (start && e.pointerType === 'touch' && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) { start = null; clearTimeout(timer); }
  }, { passive: true });
  document.addEventListener('pointercancel', () => { start = null; clearTimeout(timer); });
  document.addEventListener('contextmenu', e => { if (held) e.preventDefault(); });
  document.addEventListener('click', e => {
    if (held) { held = false; start = null; e.preventDefault(); e.stopPropagation(); return; }
    if (e.pointerType !== 'touch' || !start) return;
    clearTimeout(timer);
    start = null;
    if (e.target.closest(LINK)) return;
    const s = statAt(e.clientX, e.clientY);
    if (s) show(s, e.clientX, e.clientY);
  }, true);

  // The stat under the box can be redrawn or removed at any time.
  new MutationObserver(list => {
    if (shownFor && !shownFor.isConnected) hide();
    for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && n !== box) reach(n);
  }).observe(document.body, { childList: true, subtree: true });
  reach(document.body);
}
