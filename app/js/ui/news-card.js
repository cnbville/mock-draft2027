// The card on the first screen that says what is new: Players when there is PFF data, else Home. Gone once it is closed or the list was open.
import { h, icon } from './dom.js';
import { NEWS, news } from '../news.js';
import { store } from '../store.js';

const SAID = 3;      // how many it names
export const seenNews = () => store.setting('news', NEWS[0].id);

export function newsCard(D, T) {
  if (store.setting('news') === NEWS[0].id) return '';
  const lines = news(D, T).flatMap(g => g.lines.slice(0, 1)).slice(0, SAID), all = news(D, T).reduce((a, g) => a + g.lines.length, 0);
  return h`<aside class="nw-card surface" aria-label="What's new"><p><b>New in this version</b><span>${lines.map((l, i) => (i ? l.name[0].toLowerCase() + l.name.slice(1) : l.name)).join(', ')}, and ${all - lines.length} more.</span></p>
    <a class="btn small" href="#news">See what's new</a><button type="button" class="icon-btn clear" data-news-close aria-label="Close">${icon('close')}</button></aside>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-news-close]');
  if (b) { seenNews(); b.closest('.nw-card').remove(); }
});
