// What's new (#news): everything new in this version, each line a link to it, and the versions before it below. The list is ../news.js.
import { h, icon } from '../ui/dom.js';
import { dateLong } from '../ui/fmt.js';
import { NEWS, news } from '../news.js';
import { seenNews } from '../ui/news-card.js';
import { loadTracker } from '../tracker.js';

export function view(el, D) {
  let live = true;
  seenNews();
  loadTracker().catch(() => null).then(T => {
    if (!live) return;
    const list = v => news(D, T, v).map(g => h`<section class="nw-group"><h2>${g.title}</h2><ul>${g.lines.map(l => h`<li><a class="surface" href="${l.href}"><span><b>${l.name}</b>${l.text}</span>${icon('right')}</a></li>`)}</ul></section>`);
    const [first, ...before] = NEWS.filter(v => news(D, T, v).length);        // a version can have news for the Mac app alone
    el.innerHTML = String(h`<div class="page below-top">
      <div class="screen-head"><p class="label">${dateLong(first.id)}</p><h1 class="screen-title">What's new</h1><p class="lede">Choose a line to go there.</p></div>
      ${list(first)}
      ${before.map(v => h`<p class="nw-older label">The version before, ${dateLong(v.id)}</p>${list(v)}`)}
    </div>`);
  });
  return () => { live = false; };
}
