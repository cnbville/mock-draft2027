// Getting new PFF data, in the Player Tracker Mac app. mac/main.swift does the work in the background; this shows it.
//   startPff({busy, ready, problem})   follow the work. busy(few words) while PFF files are fetched or read, busy(null) after. ready() once
//                             new data is on disk, unless nobody touched the page yet: then it loads the new data by itself.
//                             problem(text) when the PFF folder can't be read.
//   <pff-update>              the button, or what is happening right now. Prints nothing outside the Mac app.
import { tracker } from '../platform.js';
import { updateWords } from '../tracker.js';
import { h, icon, toast } from './dom.js';

let state = { phase: 'idle' };
let ready = false, touched = false;
if (tracker) for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { touched = true; }, { once: true, passive: true, capture: true });

const built = async () => {
  try { return (await (await fetch('local/meta.json', { cache: 'no-cache' })).json()).built; } catch (e) { return null; }
};
const opened = tracker && built();     // the data this page was opened with

export async function startPff(on) {
  if (!tracker) return;
  const shown = await opened;
  const take = async s => {
    const told = state.error;
    state = s;
    const share = s.total ? `: ${Math.floor(100 * s.done / s.total)}%` : '';
    if (s.folder) on.problem(s.error);
    else on.busy(s.phase === 'fetch' ? `Updating${share}` : s.phase === 'read' ? (s.total && s.done === s.total ? 'Rating the class' : `Reading${share}`) : null);
    if (s.phase === 'idle' && !ready && await built() !== shown) {
      if (!shown || !touched) { location.reload(); return; }      // the first time there was nothing to look at yet
      ready = true;
      on.ready();
    } else if (s.error && s.error !== told && !/^#(players|about)/.test(location.hash)) {   // those two screens show it themselves
      toast(s.error, { ms: 9000, action: s.folder ? { label: 'Choose it', run: () => tracker.call('folder') } : undefined });
    }
    document.querySelectorAll('pff-update').forEach(e => e.draw());
  };
  window.addEventListener('tracker', e => take(e.detail));
  take(await tracker.call('state'));
}

if (tracker) {
  customElements.define('pff-update', class extends HTMLElement {
    connectedCallback() {
      this.draw();
      this.addEventListener('click', e => {
        const b = e.target.closest('[data-call]');
        if (b) tracker.call(b.dataset.call);
        if (e.target.closest('[data-reload]')) location.reload();
      });
    }

    draw() {
      const s = state, text = updateWords(s), share = s.total && s.done < s.total ? s.done / s.total : null;
      const button = (call, name, icn, title = '', cls = 'ghost') => h`<button type="button" class="btn small ${cls}" data-call="${call}" title="${title}">${icon(icn)}${name}</button>`;
      this.innerHTML = String(s.phase !== 'idle'
        ? h`<p role="status">${text}${this.hasAttribute('first') && s.phase === 'read' ? '. This takes a few minutes the first time, and the page then opens by itself.' : ''}</p>
          <span class="pffbar${share == null ? ' wait' : ''}"><i style="width:${share == null ? 30 : (share * 100).toFixed(1)}%"></i></span>`
        : h`${text ? h`<p class="${s.error ? 'bad' : ''}">${text}</p>` : ''}
          ${ready ? h`<button type="button" class="btn small primary" data-reload>${icon('refresh')}Show the new data</button>`
          : s.folder ? h`${button('folder', 'Choose the PFF folder', 'search', '', 'primary')}${button('look', 'Look again', 'refresh')}`
          : button('get', 'Get new PFF data', 'download', 'Fetches this season\'s tables from PFF again. Takes about 10 minutes, and you can go on working.')}`);
    }
  });
}
