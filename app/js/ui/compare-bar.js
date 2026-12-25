// Collects players for the comparison: a Compare button on any row or page, and the bar that shows who is picked.
//   cmpBtn(id, name, {s, icon})   the button (a pick for one season when s is set, such as 'fbs2025')
//   initCompareBar(T)             called once by the tracker screens; safe to call again
//   refreshCompareBar()           shows or hides the bar for the current screen (main.js calls it on every route)
import { h, icon, toast, $$ } from './dom.js';
import { mark, homeOf } from './tracker-parts.js';
import { plural } from './fmt.js';
import { picks, picked, togglePick, setPicks, format, MAX } from '../compare.js';

const cls = (yes, small) => `btn small ${yes ? 'primary' : 'ghost'} tk-cmp${small ? ' only' : ''}`;
const label = (yes, name) => (yes ? `Picked: take ${name} out of the comparison` : `Compare ${name}`);
const inner = (yes, small) => h`${icon(yes ? 'check' : 'compare')}${small ? '' : yes ? 'Picked' : 'Compare'}`;
export function cmpBtn(id, name, { s = '', small = false } = {}) {
  const yes = picked(id, s);
  return h`<button type="button" class="${cls(yes, small)}" data-cmp="${id}" data-s="${s}" data-name="${name}" aria-pressed="${String(yes)}" aria-label="${label(yes, name)}" title="${small ? label(yes, name) : ''}">${inner(yes, small)}</button>`;
}

let T = null, bar = null;
export function refreshCompareBar() {
  if (!bar) return;
  const list = picks(), route = document.body.dataset.route;
  bar.hidden = !list.length || !['players', 'history', 'roster'].includes(route);
  document.body.classList.toggle('has-cmpbar', !bar.hidden);
  if (bar.hidden) return;
  bar.innerHTML = String(h`<span class="cmpbar-who">${list.map(p => {
    const x = T.byId.get(p.id), w = x && homeOf(x);
    return x ? h`<button type="button" data-cmp="${p.id}" data-s="${p.s}" data-name="${x.name}" aria-label="${label(true, x.name)}">${mark(T, w.lg, w.f, 26)}<b>${x.name}</b>${icon('close')}</button>` : '';
  })}</span><span class="cmpbar-go"><button type="button" class="btn small ghost" data-cmp-clear>Clear</button>
    <a class="btn small primary" href="#compare/${format(list)}">${list.length > 1 ? `Compare ${plural(list.length, 'player')}` : 'Open the comparison'}</a></span>`);
}

export function initCompareBar(tracker) {
  T = tracker;
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'cmpbar';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Players picked to compare');
    document.body.append(bar);
    document.addEventListener('click', e => {
      if (e.target.closest('[data-cmp-clear]')) { setPicks([]); return; }
      const b = e.target.closest('[data-cmp]');
      if (!b) return;
      e.preventDefault();
      if (!togglePick(+b.dataset.cmp, b.dataset.s)) toast(`${MAX} players is the most you can compare. Remove one first.`);
    });
    document.addEventListener('md:compare', () => {
      for (const b of $$('.tk-cmp[data-cmp]')) {
        const yes = picked(+b.dataset.cmp, b.dataset.s), small = b.classList.contains('only');
        b.className = cls(yes, small);
        b.setAttribute('aria-pressed', String(yes));
        b.setAttribute('aria-label', label(yes, b.dataset.name));
        b.innerHTML = String(inner(yes, small));
      }
      refreshCompareBar();
    });
  }
  refreshCompareBar();
}
