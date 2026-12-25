// Combine results on the tracker's pages: the block on a player's history. The numbers come from ../combine.js.
import { h } from './dom.js';
import { src } from './parts.js';
import { num, ordinal, dash, posPlural } from './fmt.js';
import { TESTS, show, event } from '../combine.js';

export const withUnit = ([key, , unit], v) => { const s = show(key, v); return s == null ? dash : unit ? `${s} ${unit}` : s; };

export function combineBlock(r) {
  const did = TESTS.filter(([k]) => r.v[k] != null), tests = did.filter(([k]) => k !== 'height' && k !== 'weight').length;
  if (!did.length) return '';
  return h`<section class="tk-combine"><div class="tk-ghead"><h3>${event(r.year)}</h3>${r.score == null ? '' : h`<p class="tk-ath" data-tip="combine.score">Athletic score <b>${num(r.score, 1)}</b> of 10</p>`}</div>
    <div class="tk-pcts" style="--rows:${Math.ceil(did.length / 2)}">${did.map(t => { const [k, label] = t, n = r.pct[k];
      return h`<div class="tk-pct"><span data-tip="combine.${k}" data-tip-name="${label}">${label}</span><b>${withUnit(t, r.v[k])}</b>${n == null ? h`<i></i><em>${dash}</em>` : h`<i data-tip="combine.percentile" role="img" aria-label="${ordinal(n)} percentile"><s style="width:${n}%"></s></i><em data-tip="combine.percentile">${ordinal(n)}</em>`}</div>`; })}</div>
    <p class="note">${src('published', 'Pro Football Reference')} ${src('computed', 'Percentiles')} among ${posPlural(r.group).toLowerCase()} at the combine since 2000. High is always good, so a fast time is a high one.${r.year === 2021 ? ' There was no combine in 2021, so these are the results of his pro day.' : ''}${tests ? '' : ' He was measured, but did none of the tests.'} <a class="u" href="#players/drafts" data-combine="${r.year}">Everybody in ${r.year}</a></p></section>`;
}
