// Games to watch (#watch, #watch/SCHOOL): the college games still to come with the 2027 class on both sides, who sits out, and the
// all-star games. The logic is ../college-games.js. With the tracker's data it shares the row of tabs with Players.
import { h, on, raw } from '../ui/dom.js';
import { empty, src } from '../ui/parts.js';
import { schoolLogo, schoolStyle } from '../ui/art.js';
import { int, plural, date, dayLong, posName, POS_ORDER, GAME } from '../ui/fmt.js';
import { dayOf, timeOf, gameName, roundPill, topText, outTag } from '../ui/game-parts.js';
import { exportBtn, save } from '../ui/export.js';
import { field, sitsOut, refreshCollege, TOP } from '../college-games.js';
import { watchFile } from '../class-export.js';
import { fileName } from '../export.js';
import { loadTracker } from '../tracker.js';
import { address, newestOf } from '../team-season.js';
import { store } from '../store.js';
import { tabs } from './players.js';

const SHOWN = 6;      // players per team before "Show all"
const state = { list: '', pos: '', order: 'day', out: '' };
const LISTS = [['', 'Everybody'], ['mine', 'My Board'], ['follow', 'Following']], ORDERS = [['day', 'By day'], ['top', `Most of the top ${TOP}`]], OUT = [['', 'Show them too'], ['no', 'Leave them out']];

export function view(el, D, arg) {
  let live = true, open = new Set(), T = null, jump = arg ?? '', here = '';
  const offs = [];
  loadTracker().catch(() => null).then(got => {
    if (!live) return;
    T = got;
    const pick = (key, label, opts) => h`<label><span class="label">${label}</span><select class="select" data-k="${key}">${opts.map(([v, l]) => h`<option value="${v}" ${v === state[key] ? 'selected' : ''}>${l}</option>`)}</select></label>`;
    if (!T && state.list === 'follow') state.list = '';
    el.innerHTML = String(h`<div class="page below-top">
      <div class="screen-head"><p class="label">${T ? 'Player tracker' : '2027 class'}</p><h1 class="screen-title">Games to watch</h1><p class="lede"></p><p class="note gm-src"></p></div>
      ${T ? h`<div class="tk-tabs"></div>` : ''}
      <div class="surface tk-filters">${pick('list', 'Show', T ? LISTS : LISTS.slice(0, 2))}${pick('pos', 'Position', [['', 'All'], ...POS_ORDER.map(g => [g, posName(g)])])}${pick('out', 'Who sits out', OUT)}${pick('order', 'Order', ORDERS)}</div>
      <div class="tk-bar"><p class="note tk-count" role="status"></p>${exportBtn()}</div>
      <div class="gm-list"></div></div>`);
    if (T) el.querySelector('.tk-tabs').append(tabs('watch'));
    draw();
    refreshCollege(D);
  });

  // The players of a game or an all-star game that the filters leave
  const wanted = star => {
    const only = state.list === 'mine' ? new Set(store.get().board) : state.list === 'follow' ? new Set(store.get().follow.map(id => T?.prospectOf.get(id)).filter(Boolean)) : null;
    return p => (!only || only.has(p.id)) && (!state.pos || p.group === state.pos) && !(!star && state.out && sitsOut(D, p)?.out);
  };
  function shown() {
    const F = field(D), want = wanted(), star = wanted(true), cut = g => ({ ...g, sides: g.sides.map(s => ({ ...s, players: s.players.filter(want) })) });
    const games = F.games.map(cut).filter(g => g.sides.some(s => s.players.length)), stars = F.stars.map(s => ({ ...s, players: s.players.filter(star) })).filter(s => s.players.length);
    if (state.order === 'top') games.sort((a, b) => b.top - a.top || a.best[0]?.board_rank - b.best[0]?.board_rank);
    return { F, games, stars, later: state.list || state.pos ? [] : F.later };      // nobody knows who plays in those
  }

  // The school's season in the tracker, when that is open
  const seasons = new Map(), season = s => { if (T && !seasons.has(s)) seasons.set(s, newestOf(T, 'ncaa', s)); return seasons.get(s); };
  const schoolName = s => (season(s) ? h`<b><a href="#roster/${address(season(s))}">${s}</a></b>` : h`<b>${s}</b>`);
  const person = (p, x) => h`<li class="${x?.out ? 'out' : ''}"><a href="#player/${p.id}"><i data-tip="board rank">${p.board_rank}</i><b>${p.name}</b><small title="${posName(p.group)}">${p.group}</small></a>${outTag(x)}</li>`;
  function card(g) {
    const key = g.game ?? g.home, all = open.has(key), day = dayOf(g), sides = g.sides ?? [0, 1].map(i => ({ players: g.players.slice(0, all ? undefined : 2 * SHOWN).filter((p, n, a) => (n < Math.ceil(a.length / 2)) === !i) }));
    const more = g.sides ? Math.max(...g.sides.map(s => s.players.length)) > SHOWN : g.players.length > 2 * SHOWN, count = g.sides ? g.sides.reduce((a, s) => a + s.players.length, 0) : g.players.length;
    return h`<article class="gm-game surface" data-game="${key}" style="${raw(g.home ? schoolStyle(g.home) : '')}">
      <header><p class="gm-when"><b>${g.sides && state.order === 'day' ? timeOf(g) : `${dayLong(day)}${g.at || g.tbd ? `, ${timeOf(g)}` : ''}`}</b>${roundPill(g)}</p><h3>${gameName(g)}</h3>
        <p class="note">${[g.where, g.sides ? h`<span data-tip="top 100 who play">${topText(g)}</span>` : `${plural(count, 'player')} accepted the invitation`].filter(Boolean).map((x, i) => h`${i ? ' · ' : ''}${x}`)}</p></header>
      <div class="gm-sides">${sides.map(s => h`<div>${s.school ? h`<p class="gm-school">${schoolLogo(s.school, 34)}${schoolName(s.school)}<small>${s.players.length ? plural(s.players.length, 'prospect') : 'No one in the class'}</small></p>` : ''}<ol>${g.sides ? (all ? s.players : s.players.slice(0, SHOWN)).map(p => person(p, sitsOut(D, p))) : s.players.map(p => person(p))}</ol></div>`)}</div>
      ${more ? h`<button type="button" class="btn small ghost" data-all="${key}" aria-expanded="${String(all)}">${all ? 'Show fewer' : `Show all ${count}`}</button>` : ''}</article>`;
  }

  // A playoff game whose teams come from the round before
  const soon = g => h`<article class="gm-game surface"><header><p class="gm-when"><b>${state.order === 'day' ? timeOf(g) : `${dayLong(dayOf(g))}, ${timeOf(g)}`}</b>${roundPill(g)}</p><h3>${gameName(g)}</h3>
    <p class="note">${g.where} · Teams not known yet</p></header></article>`;

  function draw() {
    const { F, games, stars, later } = shown(), S = D.college_games, all = [...games, ...later].sort((a, b) => a.at.localeCompare(b.at)), days = [...new Set(all.map(dayOf))], n = new Set(games.flatMap(g => g.sides.flatMap(s => s.players.map(p => p.id)))).size;
    const outs = Object.values(S?.out ?? {}), asOf = outs.reduce((a, x) => (x[3] > a ? x[3] : a), ''), from = [...new Set(outs.map(x => x[2]))];
    el.querySelector('.lede').textContent = F.games.length ? `${plural(F.games.length, 'college game')} still to come, with ${int(F.games.reduce((a, g) => a + g.n, 0))} players of the 2027 class. Times are on your clock.`
      : F.later.length ? 'The next playoff games have no teams yet. Their players show up here as soon as the schedule has them.' : F.stars.length ? 'The college season is over. What is left are the all-star games before the draft.' : 'No college games are left before the draft.';
    el.querySelector('.gm-src').innerHTML = String(h`${src('published', `Schedule: cfbfastR, ${S?.live ? 'live' : `as of ${date(S?.fetchedAt ?? S?.built)}`}`)}${asOf ? h` ${src('published', `Who sits out: ${from.join(', ')}, as of ${date(asOf)}`)}` : ''}`);
    el.querySelector('.tk-count').textContent = `${plural(games.length, 'game')}, ${plural(n, 'player')}${stars.length ? `, and ${plural(stars.length, 'all-star game')}` : ''}.`;
    el.querySelector('[data-export]').disabled = !games.length && !stars.length;
    const list = el.querySelector('.gm-list');
    list.innerHTML = String(all.length || stars.length ? h`${state.order === 'top' ? h`<div class="gm-day">${games.map(card)}${later.map(soon)}</div>` : days.map(day => h`<h2>${dayLong(day)}</h2><div class="gm-day">${all.filter(g => dayOf(g) === day).map(g => (g.sides ? card(g) : soon(g)))}</div>`)}
      ${stars.length ? h`<h2>All-star games</h2><div class="gm-day">${stars.map(card)}</div>` : ''}`
      : empty(state.list === 'mine' && !store.get().board.length ? { title: 'My Board is empty', text: 'Press the star on any player of the 2027 class.', iconName: 'star' } : state.list === 'follow' && !store.get().follow.length ? { title: 'You follow no one yet', text: 'Press Follow on any player.', iconName: 'star' }
        : F.games.length || F.stars.length ? { title: 'No game matches', text: 'Loosen a filter.', iconName: 'search' } : { title: 'No games left', text: 'The next ones show up here once the schedule has them.', iconName: 'search' }));
    if (jump) here = games.find(g => g.sides.some(s => s.school === jump))?.home ?? jump;
    const at = here ? list.querySelector(`[data-game="${CSS.escape(here)}"]`) : null;
    at?.classList.add('here');                  // also after the live schedule arrived and the list is drawn again
    if (at && jump) { jump = ''; at.scrollIntoView({ block: 'center' }); }
  }

  offs.push(on(el, 'change', '[data-k]', (e, x) => { state[x.dataset.k] = x.value; draw(); }),
    on(el, 'click', '[data-all]', (e, b) => { const k = b.dataset.all; if (!open.delete(k)) open.add(k); draw(); el.querySelector(`[data-all="${CSS.escape(k)}"]`)?.focus({ preventScroll: true }); }),
    on(el, 'click', '[data-export]', () => {
      const { games, stars } = shown(), label = (opts, v) => opts.find(([x]) => x === v)[1];
      save(fileName('games to watch', state.list && label(LISTS, state.list), state.pos), watchFile(D, games, stars, [['Players', label(LISTS, state.list)], ['Position', state.pos ? posName(state.pos) : 'All']]), plural(games.length + stars.length, 'game'));
    }));
  const again = () => { if (T !== null || el.querySelector('.gm-list')) draw(); };
  document.addEventListener('md:college', again);
  return () => { live = false; offs.forEach(f => f()); document.removeEventListener('md:college', again); };
}
