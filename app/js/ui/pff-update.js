// Getting new PFF data, in the Player Tracker Mac app. mac/main.swift does the work in the background; this shows it.
//   startPff({busy, ready})   follow the work. busy(few words) while PFF files are fetched or read, busy(null) after. ready() once new data is
//                             on disk.
//   <pff-update>              the button, or what is happening right now. Prints nothing outside the Mac app.
import { tracker } from '../platform.js';
import { updateWords } from '../tracker.js';
import { h, icon, toast } from './dom.js';

let state = { phase: 'idle' };
let ready = false;

const built = async () => {
  try { return (await (await fetch('local/meta.json', { cache: 'no-cache' })).json()).built; } catch (e) { return null; }
};
const opened = tracker && built();     // the data this page was opened with

export async function startPff(on) {
  if (!tracker) return;
  const shown = await opened;
  const take = async s => {
    const was = state;
    state = s;
    const share = s.total ? `: ${Math.floor(100 * s.done / s.total)}%` : '';
    on.busy(s.phase === 'fetch' ? `Updating${share}` : s.phase === 'read' ? `Reading${share}` : null);
    if (s.phase === 'idle' && !ready && await built() !== shown) {
      if (!shown) { location.reload(); return; }      // the first time there was nothing to look at yet
      ready = true;
      on.ready();
    } else if (s.phase === 'idle' && was.phase !== 'idle' && s.error && !document.querySelector('pff-update')) toast(s.error, { ms: 9000 });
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
        if (e.target.closest('[data-get]')) tracker.call('get');
        if (e.target.closest('[data-reload]')) location.reload();
      });
    }

    draw() {
      const busy = state.phase !== 'idle', text = updateWords(state);
      this.innerHTML = String(busy
        ? h`<p role="status">${text}</p><span class="pffbar${state.total ? '' : ' wait'}"><i style="width:${state.total ? (state.done / state.total * 100).toFixed(1) : 30}%"></i></span>`
        : h`${ready ? h`<button type="button" class="btn small primary" data-reload>${icon('refresh')}Show the new data</button>`
          : h`<button type="button" class="btn small ghost" data-get title="Fetches this season's tables from PFF again. Takes about 10 minutes, and you can go on working.">${icon('download')}Get new PFF data</button>`}
          ${text ? h`<p class="${state.error ? 'bad' : ''}">${text}</p>` : ''}`);
    }
  });
}
