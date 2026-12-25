// The saved searches of a tab, a row of buttons above its filters, and the "Save this search" button. The logic is ../searches.js.
//
//   saveBtn()                                  for the toolbar of the tab
//   savedRow(el, T, tab, state, open)          fills el. open() draws the tab again after the filters in state changed
//     .draw()                                  after every change of the filters, so the search on screen is marked
//     .ask(facts)                              asks for a name and saves the filters on screen
//     .close()
import { h, on, icon, bottomSheet, toast } from './dom.js';
import { store } from '../store.js';
import { snapshot, restore, same, nameFor, NEWEST } from '../searches.js';

export const saveBtn = () => h`<button type="button" class="btn small ghost" data-savesearch>${icon('plus')}Save this search</button>`;

export function savedRow(el, T, tab, state, open) {
  const mine = () => store.get().searches.filter(s => s.tab === tab);
  let names = null;
  const draw = () => {
    const list = mine(), now = JSON.stringify(list.map(s => s.name));
    if (now !== names) {                    // otherwise only the marks change, and the keyboard stays where it is
      names = now;
      el.hidden = !list.length;
      el.innerHTML = String(list.length ? h`<span class="label">Saved searches</span>${list.map((s, i) => h`<span class="tk-mine"><button type="button" data-go="${i}">${s.name}</button><button type="button" data-gone="${i}" aria-label="Remove the saved search ${s.name}">${icon('close')}</button></span>`)}` : '');
    }
    // The one with the same table or chart, or else every one with these filters
    const exact = list.find(s => same(T, tab, state, s.with, true));
    for (const b of el.querySelectorAll('[data-go]')) { const one = list[+b.dataset.go], on = exact ? one === exact : same(T, tab, state, one.with); b.setAttribute('aria-pressed', String(on)); b.parentElement.classList.toggle('on', on); }
  };
  const put = list => { store.setSearches([...store.get().searches.filter(s => s.tab !== tab), ...list]); draw(); };
  const ask = facts => {
    const now = snapshot(T, tab, state), was = mine().find(s => same(T, tab, state, s.with, true)), follows = [now.season, now.years].includes(NEWEST);
    const bs = bottomSheet({
      label: 'Save this search', initialFocus: 'input',
      content: String(h`<form class="tk-save"><h3>Save this search</h3><label><span class="label">Name</span><input class="input" maxlength="80" autocomplete="off" value="${was?.name ?? nameFor(follows ? facts.filter(([label]) => !['Season', 'Played in'].includes(label)) : facts)}"></label>
        <p class="note">The filters and the order are saved, not the players: after an update the search finds the new ones too.${follows ? ' It always looks at the newest season in your files.' : ''} The searches are part of the file you export in My Board.</p>
        <div class="actions"><button class="btn small primary" type="submit">Save</button><button class="btn small ghost" type="button" data-close>Cancel</button></div></form>`),
    });
    const input = bs.body.querySelector('input');
    input.select();
    bs.body.querySelector('[data-close]').onclick = () => bs.close();
    bs.body.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) { input.focus(); return; }
      const list = mine(), one = { tab, name, with: now }, at = list.findIndex(s => s === was || s.name.toLowerCase() === name.toLowerCase());
      put(at < 0 ? [...list, one] : list.map((s, i) => (i === at ? one : s)));
      bs.close();
      toast(at < 0 ? 'Search saved.' : 'Saved search changed.');
    };
  };
  const offs = [on(el, 'click', '[data-go]', (e, b) => {
    const i = +b.dataset.go, filters = restore(T, tab, mine()[i].with);
    if (!filters) { toast('This search does not fit your files any more.'); return; }
    Object.assign(state, filters, tab === 'stats' ? { other: null } : {});
    open(); draw();
    el.querySelector(`[data-go="${i}"]`)?.focus({ preventScroll: true });
  }), on(el, 'click', '[data-gone]', (e, b) => {
    const before = mine();
    put(before.filter((s, i) => i !== +b.dataset.gone));
    toast('Saved search removed.', { action: { label: 'Undo', run: () => put(before) } });
  })];
  draw();
  return { draw, ask, close: () => offs.forEach(f => f()) };
}
