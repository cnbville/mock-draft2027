// Your own calls on the screens (../calls.js): the choice on a player's page, the one next to a team's need, and the line that says how many
// count. After each change D follows, and an md:calls event lets the open screens draw themselves again.
import { h, on, icon, bottomSheet, $$ } from './dom.js';
import { date, localDay, plural, posName } from './fmt.js';
import { teamArt } from './art.js';
import { seg } from './parts.js';
import { store } from '../store.js';
import { applyCalls, mine, NEED, LAST_PLACE } from '../calls.js';

let D = null, last = '';
const apply = () => { last = JSON.stringify(store.get().calls); applyCalls(D, store.get().calls); };
const again = () => { apply(); document.dispatchEvent(new CustomEvent('md:calls')); };
export function initCalls(data) {
  D = data;
  apply();
  document.addEventListener('md:board', () => { if (JSON.stringify(store.get().calls) !== last) again(); });      // read from a file, or changed in another window
}
function change(fn) {
  const c = structuredClone(store.get().calls);
  fn(c);
  store.setCalls(c);
  again();
}
export const sayEnter = (id, to) => change(c => { c.enter ??= {}; if (to) c.enter[id] = { to, on: localDay(new Date()) }; else delete c.enter[id]; });
export const sayPlace = (id, no) => change(c => { c.place ??= {}; if (no) c.place[id] = { no: Math.max(1, Math.min(LAST_PLACE, Math.round(no))), on: localDay(new Date()) }; else delete c.place[id]; });
export const sayNeed = (t, g, word) => change(c => {
  const n = (c.needs ??= {})[t] ??= {};
  if (word) n[g] = word; else delete n[g];
  if (!Object.keys(n).length) delete c.needs[t];
});

const ENTER = [['', 'From the data'], ['in', 'He enters'], ['out', 'He stays']];
const FOLLOWS = 'Every mock draft and simulation you start from now on follows it.';

// On a player's page: fills the box
export function enterChoice(box, p) {
  const yours = p.decision?.yours ? p.decision : null;
  box.innerHTML = String(h`<p><b>${yours ? 'Your call' : 'Do you know more?'}</b><span>${yours ? `${date(yours.date)}. ${FOLLOWS}` : 'Say what he does. Your mock drafts and simulations follow it.'}</span></p>`);
  box.append(seg(ENTER.map(([value, label]) => ({ value, label })), yours?.status ?? '', to => sayEnter(p.id, to), 'Does he enter the draft?'));
}

// On a player's page too: where the league has him, when the public boards are behind or wrong
export function placeChoice(box, p) {
  const boards = p.consensus_rank ? `The public boards say No. ${p.consensus_rank}.` : 'He is on no public board.';
  box.innerHTML = String(h`<p><b>${p.league ? `Your call: the league has him around No. ${p.league}` : 'Does the league see him differently?'}</b><span>${p.league ? `${date(p.leagueOn)}. ${boards} ${FOLLOWS}` : `${boards} Write down another place, and your mock drafts and simulations start him there.`}</span></p>
    <span class="cl-place"><label for="clPlace">No.</label><input class="input" id="clPlace" type="number" min="1" max="${LAST_PLACE}" step="1" inputmode="numeric" value="${p.league ?? ''}" placeholder="${p.consensus_rank ?? p.board_rank}" aria-label="His place in the eyes of the league">${p.league ? h`<button type="button" class="btn small ghost" data-noplace>${p.consensus_rank ? 'As the boards say' : 'Take it back'}</button>` : ''}</span>`);
  box.querySelector('input').onchange = e => { const no = +e.target.value; if (no !== (p.league ?? 0)) sayPlace(p.id, no > 0 ? no : 0); };
  const back = box.querySelector('[data-noplace]');
  if (back) back.onclick = () => sayPlace(p.id, 0);
}

// Next to a need on a team's page
export const needChoice = (g, word) => h`<select class="select" data-need="${g}" aria-label="Need at ${posName(g)}">${[['', 'From the data'], ...NEED.map(([w]) => [w, w])].map(([v, l]) => h`<option value="${v}" ${v === (word ?? '') ? 'selected' : ''}>${l}</option>`)}</select>`;

// "Your own calls count: 1 player, 2 team needs", with a way to see them. Empty without any. In a box with data-mine it stays up to date
export function callsLine() {
  const m = mine(D), n = new Set([...m.players, ...m.places]).size, k = m.needs.length;
  return !n && !k ? '' : h`<p class="cl-line note">${icon('check')}<span>Your own calls count: ${[n && plural(n, 'player'), k && plural(k, 'team need')].filter(Boolean).join(', ')}.</span><button type="button" class="btn small ghost" data-calls>See them</button></p>`;
}
on(document, 'click', '[data-calls]', () => openCalls());
document.addEventListener('md:calls', () => { for (const box of $$('[data-mine]')) box.innerHTML = String(callsLine()); });

function openCalls() {
  const body = () => {
    const m = mine(D), row = (name, href, says, back) => h`<li><span><b><a href="${href}">${name}</a></b><small>${says}</small></span><button type="button" class="icon-btn clear" data-back="${back}" aria-label="Take back: ${name}, ${says}">${icon('close')}</button></li>`;
    return h`<h3 class="wide">Your own calls</h3>
      ${m.players.length + m.places.length + m.needs.length ? h`<ul class="cl-list">${m.players.map(p => row(p.name, `#player/${p.id}`, `${p.group}, ${p.school}. ${p.decision.status === 'in' ? 'Enters the draft' : 'Stays in school'}`, p.id))}
        ${m.places.map(p => row(p.name, `#player/${p.id}`, `${p.group}, ${p.school}. The league has him around No. ${p.league}`, `place ${p.id}`))}
        ${m.needs.map(n => row(teamArt(n.team).name, `#team/${n.team}`, `${posName(n.g)}: ${n.word.toLowerCase()} need`, `${n.team} ${n.g}`))}</ul>`
        : h`<p class="muted">None. The app goes by its data.</p>`}
      <p class="note">${FOLLOWS} Change them on the page of a player or a team.</p>`;
  };
  const bs = bottomSheet({ content: body(), label: 'Your own calls' });
  bs.el.addEventListener('click', e => {
    const b = e.target.closest('[data-back]');
    if (b) {
      const [a, g] = b.dataset.back.split(' ');
      if (a === 'place') sayPlace(g, 0); else if (g) sayNeed(a, g, ''); else sayEnter(a, '');
      bs.set(body());
    } else if (e.target.closest('a')) bs.close('code');
  });
}
