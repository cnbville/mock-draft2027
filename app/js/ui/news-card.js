// The card on the first screen that says what is new: Players when there is PFF data, else Home. Gone once it is closed or the list was open.
import { h, icon } from './dom.js';
import { NEWS, news } from '../news.js';
import { store } from '../store.js';

const SAID = 3;      // how many it names
export const seenNews = () => store.setting('news', NEWS[0].id);

export function newsCard(D, T) {
  if (store.setting('news') === NEWS[0].id) return '';
  const groups = news(D, T), all = groups.flatMap(g => g.lines), lines = all.length > SAID ? groups.flatMap(g => g.lines.slice(0, 1)).slice(0, SAID) : all;
  const names = lines.map((l, i) => (i ? l.name[0].toLowerCase() + l.name.slice(1) : l.name));
  if (all.length > lines.length) names.push(`${all.length - lines.length} more`);
  return h`<aside class="nw-card surface" aria-label="What's new"><p><b>New in this version</b><span>${names.length > 2 ? `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}` : names.join(' and ')}.</span></p>
    <a class="btn small" href="#news">See what's new</a><button type="button" class="icon-btn clear" data-news-close aria-label="Close">${icon('close')}</button></aside>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-news-close]');
  if (b) { seenNews(); b.closest('.nw-card').remove(); }
});
