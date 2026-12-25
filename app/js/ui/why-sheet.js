// Why a team took him: its own list at that pick, and what spoke for him and against him next to anybody else on it. The numbers are the
// draft AI's (ai/why.js PARTS), as recorded when the pick was made. At one of your picks it shows whom the AI would have taken for you.
import { h, bottomSheet } from './dom.js';
import { face } from './face.js';
import { src } from './parts.js';
import { num, plural } from './fmt.js';
import { nick } from './draft-parts.js';
import { against, shortList } from '../ai/why.js';
import { mockOf, saidOf } from '../mocks.js';

const inHundred = c => (c >= 0.995 ? 'nearly always' : c < 0.005 ? 'less than once in 100 drafts' : `in ${Math.round(100 * c)} of 100 drafts`);

// Is there something to show for pick k?
export const hasWhy = (S, k) => !!S.record?.[k]?.list?.length && S.picks[k]?.player != null;

export function whySheet(D, S, k, onClose) {
  const pick = S.picks[k], list = shortList(S.record[k].list, pick.player), him = list.find(x => x.i === pick.player), P = x => D.prospects[x.i], last = x => P(x).name.replace(/ (Jr\.|Sr\.|II|III|IV|V)$/, '').split(' ').slice(1).join(' ') || P(x).name;
  const yours = pick.how === 'user', forYou = pick.how === 'user-auto', moved = pick.target === pick.player, top = list[0], team = nick(pick.owner), title = yours ? `What the AI thought of your pick, ${P(him).name}` : `Why the ${forYou ? `AI took ${P(him).name} for you` : `${team} took ${P(him).name}`}`;
  let other = list.find(x => x !== him);

  const lead = [
    moved ? 'They traded up for him.' : '',
    him.place === 1 ? `He was first on ${yours ? 'the AI\'s list for you' : 'their list'}.` : `He was No. ${him.place} on ${yours ? 'the AI\'s list for you' : 'their list'}, behind ${P(top).name}.`,
    moved ? '' : `In this spot ${yours ? 'the AI' : 'they'} would take him ${inHundred(him.chance)}.`,
    !yours && !moved && him.place > 1 && him.chance < top.chance / 4 ? 'So this pick was a surprise.' : ''].filter(Boolean).join(' ');

  // The experts only cover round 1. Later on they are worth a line for a player they had there
  const experts = pick.round === 1 || mockOf(D, P(him))?.n ? saidOf(D, P(him), pick.owner, team) : '';

  const row = x => h`<li class="${x === him ? 'him' : ''}"><button type="button" data-vs="${x.i}" ${x === him ? 'disabled' : ''} aria-pressed="${String(x === other)}"><span class="n">${x.place}</span>${face(P(x), 'round')}
    <span class="who"><b>${P(x).name}</b><small>${P(x).group} · ${P(x).school}</small></span>${x === him ? h`<span class="pill good">Taken</span>` : ''}<span class="ch"><b>${x.chance < 0.005 ? '<1' : num(100 * x.chance)}%</b><i aria-hidden="true"><u style="width:${Math.max(1, 100 * x.chance / top.chance).toFixed(0)}%"></u></i></span></button></li>`;

  function versus() {
    if (!other) return '';
    const all = against(him.parts, other.parts), big = Math.max(...all.map(x => Math.abs(x.d)), 0.5), total = all.reduce((a, x) => a + x.d, 0);
    const line = x => h`<li><span class="nm" data-tip="why.${x.key}">${x.name}</span><span class="bar" aria-hidden="true"><i class="${x.d > 0 ? 'for' : 'vs'}" style="width:${(50 * Math.abs(x.d) / big).toFixed(1)}%"></i></span><span class="v">${x.d > 0 ? '+' : '–'}${num(Math.abs(x.d), 1)}</span></li>`;
    const fixed = all.filter(x => !x.random), drawn = all.filter(x => x.random);
    return h`<h4>${P(him).name} next to ${P(other).name}</h4>
      <p class="ends" aria-hidden="true"><span>for ${last(other)}</span><span>for ${last(him)}</span></p>
      <ul class="parts">${fixed.map(line)}</ul>
      ${drawn.length ? h`<p class="label">Drawn anew in every draft</p><ul class="parts">${drawn.map(line)}</ul>` : ''}
      <p class="sum">${Math.abs(total) < 0.05 ? 'All together they were even.' : h`All together: <b>${num(Math.abs(total), 1)}</b> for ${P(total > 0 ? him : other).name}.`} ${src('computed', 'The draft AI\'s own points')}</p>`;
  }

  const content = () => h`<div class="dr-whysheet"><p class="label">Pick ${pick.overall}, round ${pick.round}</p><h3 class="wide">${title}</h3>
    <p class="muted">${lead}</p>${experts ? h`<p class="muted">${experts} The AI does not use them.</p>` : ''}<ul class="cands" aria-label="${yours ? 'The AI\'s list for you' : 'Their list'}">${list.map(row)}</ul>
    <div class="versus" aria-live="polite">${versus()}</div>
    <p class="note">The team looked at ${plural(S.record[k].considered, 'player')}. The percent is how often it would take him if this pick were made again and again${moved ? ', without the trade' : ''}. Choose another player to compare.</p></div>`;
  const bs = bottomSheet({ content: content(), label: `Why ${P(him).name} at pick ${pick.overall}`, cls: 'dr-sheet dr-why', onClose });
  bs.el.addEventListener('click', e => {
    const b = e.target.closest('[data-vs]');
    if (!b) return;
    other = list.find(x => x.i === +b.dataset.vs);
    for (const x of bs.el.querySelectorAll('[data-vs]')) x.setAttribute('aria-pressed', String(x === b));
    bs.el.querySelector('.versus').innerHTML = String(versus());
  });
  return bs;
}
