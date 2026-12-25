// The top bar search: players and teams, with a dropdown of results.
// Keys: "/" or Cmd/Ctrl+K focuses it, arrows move, Enter opens, Esc clears and closes.
// On narrow windows it is a round button that opens into a field.

import { $, h, icon } from './dom.js';
import { face } from './face.js';
import { logo, teamArt } from './art.js';
import { rank, int } from './fmt.js';
import { words } from '../names.js';
import { loadTracker, search as searchHistory } from '../tracker.js';
import { mark, homeOf, head, span } from './tracker-parts.js';
import { address, teamYears } from '../team-season.js';

const norm = s => words(s).join(' ');

// 0 best ... 5 worst, null = no match
function scoreText(text, q, toks) {
  if (!text) return null;
  if (text === q) return 0;
  if (text.startsWith(q)) return toks.length > 1 ? 0.5 : 1;      // one word alone is a last name as often as a first name
  const words = text.split(' ');
  if (toks.every(t => words.some(w => w.startsWith(t)))) return 1;
  if (text.includes(q) || text.replaceAll(' ', '').includes(toks.join(''))) return 2;
  return null;
}

export function initSearch(D) {
  const box = $('#search'), input = $('#q'), res = $('#qres'), btn = $('#searchBtn'), cancel = $('#searchCancel');
  if (!box || !input || !res) return;

  const players = D.prospects.map(p => ({ p, n: norm(p.name), s: norm(p.school), t: norm(p.teams?.split('|').join(' ')),
    all: norm(`${p.name} ${p.group} ${p.teams?.split('|').join(' ') ?? p.school}`) }));
  const away = (D.meta.plays_on ?? []).map(([name, school]) => ({ name, school, n: norm(name) }));
  const teams = Object.values(D.teams.teams ?? {}).map(t => {
    const a = teamArt(t.abbr);
    return { t, a, n: norm(a.name), k: norm(a.nick), ab: t.abbr.toLowerCase() };
  });

  let items = [], active = -1, tracker = null, schools = [];
  loadTracker().then(t => { tracker = t; schools = t ? Object.entries(t.meta.teams.ncaa).filter(([, x]) => !x.star && x.name).map(([f, x]) => ({ f: +f, name: x.name, n: norm(x.name), big: x.confs?.at(-1)?.[2] ?? 0 })) : []; });

  function find(raw) {
    const q = norm(raw);
    if (!q) return { players: [], teams: [], schools: [] };
    const toks = q.split(' ');
    const ps = [];
    for (const x of players) {
      let sc = scoreText(x.n, q, toks);
      if (sc == null) { const s = scoreText(x.s, q, toks) ?? scoreText(x.t, q, toks); if (s != null) sc = 3 + s / 2; }
      // "qb texas", "smith ohio": every word matches the start of a word in name, position or school
      if (sc == null && toks.length > 1) { const w = x.all.split(' '); if (toks.every(t => w.some(v => v.startsWith(t)))) sc = 2.5; }
      if (sc != null) ps.push([sc, x.p.board_rank ?? 9999, x.p]);
    }
    ps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const ts = [];
    for (const x of teams) {
      let sc = x.ab === q ? 0 : scoreText(x.k, q, toks) ?? scoreText(x.n, q, toks);
      if (sc != null) ts.push([sc, x]);
    }
    ts.sort((a, b) => a[0] - b[0]);
    // Colleges have a page with the tracker's data. The big ones first, and only when the name itself fits
    const cs = q.length < 2 ? [] : schools.map(x => [scoreText(x.n, q, toks), x]).filter(([sc]) => sc != null && sc < 2).sort((a, b) => a[0] - b[0] || b[1].big - a[1].big || a[1].n.length - b[1].n.length).slice(0, 3).map(([sc, x]) => [x, teamYears(tracker, 'ncaa', x.f)[0], sc]).filter(([, y]) => y);
    return { schools: cs, players: ps.slice(0, 6), teams: ts.slice(0, 4), bestP: ps[0]?.[0] ?? 9, bestT: ts[0]?.[0] ?? 9 };
  }

  function render() {
    const q = input.value, firstPick = {};
    for (const pk of D.teams.picks) if (pk.round === 1) firstPick[pk.owner] ??= pk.slot;      // the order can change while the app is open
    const f = find(q);
    items = [];
    const teamHtml = f.teams.length ? h`<p class="qgroup">Teams</p>${f.teams.map(([, x]) => {
      const i = items.push({ href: `#team/${x.t.abbr}` }) - 1;
      const slot = firstPick[x.t.abbr];
      return h`<a class="qopt" role="option" id="qo-${i}" href="#team/${x.t.abbr}" aria-selected="false">${logo(x.t.abbr, 36)}<span><b>${x.a.name}</b><small>${x.t.division ?? ''}${x.t.record ? ` · ${x.t.record}` : ''}</small></span><em>${slot ? `Pick ${slot}` : ''}</em></a>`;
    })}` : '';
    const playerHtml = f.players.length ? h`<p class="qgroup">Players</p>${f.players.map(([, , p]) => {
      const i = items.push({ href: `#player/${p.id}` }) - 1;
      return h`<a class="qopt" role="option" id="qo-${i}" href="#player/${p.id}" aria-selected="false">${face(p, 'round')}<span><b>${p.name}</b><small>${p.group} · ${p.school}</small></span><em>${p.consensus_rank ? rank(p.consensus_rank) : `Board ${p.board_rank}`}</em></a>`;
    })}` : '';
    const schoolHtml = f.schools.length ? h`<p class="qgroup">Colleges</p>${f.schools.map(([x, y]) => h`<a class="qopt" role="option" href="#roster/${address({ ...y, team: x.f })}" aria-selected="false">${mark(tracker, 'fbs', x.f, 36)}<span><b>${x.name}</b><small>Players and games by season</small></span><em>${y.season}</em></a>`)}` : '';
    // Everyone else in the tracker, without repeating the draft prospects above
    const inClass = new Set(f.players.map(([, , p]) => tracker?.links[p.id]));
    const all = tracker && q.trim().length > 1 ? searchHistory(tracker.index, { q }) : [], past = all.filter(p => !inClass.has(p.id)).slice(0, 6);
    const pastHtml = past.length ? h`<p class="qgroup">Player history</p>${past.map(p => {
      const w = homeOf(p);
      return h`<a class="qopt" role="option" href="#history/${p.id}" aria-selected="false">${mark(tracker, w.lg, w.f, 36)}<span><b>${p.name}</b><small>${head(p)}</small></span><em>${span(p)}</em></a>`;
    })}${all.length > past.length + inClass.size ? h`<a class="qopt qall" role="option" href="#players" data-all aria-selected="false">${icon('search')}<span><b>See all ${int(all.length)} players</b></span></a>` : ''}` : '';
    // Who said he plays on in college is not in the class. With the tracker he is among the histories already
    const stays = tracker || norm(q).length < 3 ? [] : away.filter(x => scoreText(x.n, norm(q), norm(q).split(' ')) != null).slice(0, 3);
    const awayHtml = stays.length ? h`<p class="qgroup">Not in the 2027 class</p>${stays.map(x => h`<p class="qopt qaway"><span><b>${x.name}</b><small>${x.school} in 2026 · plays on in college</small></span></p>`)}` : '';
    // the stronger kind of match goes first
    const first = f.bestT < f.bestP ? [teamHtml, playerHtml] : [playerHtml, teamHtml];
    if (!first[0] && !first[1] && !schoolHtml && !pastHtml && !awayHtml) {
      res.innerHTML = String(h`<p class="qnone">No players or teams match “${q.trim()}”.</p>`);
    } else {
      // the whole name of a college is that college, not one of its players
      res.innerHTML = String(f.schools[0]?.[2] === 0 ? h`${schoolHtml}${first[0]}${first[1]}${awayHtml}${pastHtml}` : h`${first[0]}${first[1]}${schoolHtml}${awayHtml}${pastHtml}`);
      // ids follow the visual order for keyboard moves
      [...res.querySelectorAll('a.qopt')].forEach((a, i) => { a.id = `qo-${i}`; items[i] = { href: a.getAttribute('href') }; });
    }
    active = -1;
    show(!!q.trim());
  }

  function show(on) {
    res.hidden = !on;
    input.setAttribute('aria-expanded', String(on));
    if (!on) input.removeAttribute('aria-activedescendant');
  }

  function move(d) {
    const opts = [...res.querySelectorAll('a.qopt')];
    if (!opts.length) return;
    active = active < 0 && d < 0 ? opts.length - 1 : (active + d + opts.length) % opts.length;
    opts.forEach((o, i) => o.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', opts[active].id);
    opts[active].scrollIntoView({ block: 'nearest' });
  }

  function done() {
    input.value = '';
    show(false);
    box.classList.remove('open');
    input.blur();
  }

  async function go(a) {
    if (!a) return;
    let href = a.getAttribute('href');
    if ('all' in a.dataset) {      // the whole list, on the Players page. When that is open, its other address draws it again
      const { openNames } = await import('../views/players.js');
      openNames(input.value.trim());
      if (location.hash === href) href = '#players/names';
    }
    done();
    if (location.hash === href) return;
    location.hash = href;
  }

  function open() {
    box.classList.add('open');
    input.focus(); // at once, so the first key typed lands in the field
  }

  input.addEventListener('input', render);
  input.addEventListener('focus', () => { box.classList.add('open'); if (input.value.trim()) show(true); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (res.hidden && input.value.trim()) show(true); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const opts = [...res.querySelectorAll('a.qopt')];
      go(opts[active] ?? opts[0]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (input.value) { input.value = ''; show(false); } else done();
    }
  });
  res.addEventListener('mousedown', e => { if (e.target.closest('.qopt')) e.preventDefault(); }); // keep focus while clicking
  res.addEventListener('click', e => {
    const a = e.target.closest('a.qopt');
    if (!a) return;
    e.preventDefault();
    go(a);
  });
  box.addEventListener('focusout', e => {
    if (box.contains(e.relatedTarget)) return;
    show(false);
    if (!input.value) box.classList.remove('open');
  });
  btn?.addEventListener('click', () => { if (box.classList.contains('open') && document.activeElement === input) return; open(); });
  cancel?.addEventListener('click', done);
  document.addEventListener('keydown', e => {
    if (document.documentElement.classList.contains('locked')) return; // a sheet is open
    const typing = e.target.closest?.('input,textarea,select,[contenteditable="true"]');
    if ((e.key === '/' && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      open();
    }
  });
  document.addEventListener('md:search', open);      // the Mac app's Edit menu
  input.placeholder = 'Players and teams';
  btn?.setAttribute('aria-label', 'Search players and teams');
  if (btn && !btn.innerHTML.trim()) btn.innerHTML = String(icon('search'));
}
