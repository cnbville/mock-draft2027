// One player's full history (#history/PFF_ID): where he played, every season by stat group, and every game.
import { h, on } from '../ui/dom.js';
import { chips, empty, facts, src } from '../ui/parts.js';
import { date, plural, reported, size } from '../ui/fmt.js';
import { face } from '../ui/face.js';
import { roomColors, teamArt } from '../ui/art.js';
import { loadTracker, history, mainGroup, posLabel, totals, weekLabel, result, LEVELS } from '../tracker.js';
import { loadDrafts, pickText } from '../past-drafts.js';
import { mark, cell, teamOf, homeOf } from '../ui/tracker-parts.js';
import { nextFact } from '../ui/game-parts.js';
import { cmpBtn, initCompareBar } from '../ui/compare-bar.js';
import { historyFile, fileName } from '../export.js';
import { exportBtn, save } from '../ui/export.js';
import { followBtn, wireFollow, noData, openDraft } from './players.js';

const names = (T, s) => s.line.t.map(f => teamOf(T, s.lg, f)?.name ?? 'Unknown').join(', ');

export function view(el, D, arg) {
  let live = true;
  const offs = [];
  el.innerHTML = String(h`<div class="page below-top"><p class="muted">Loading his history…</p></div>`);
  (async () => {
    const T = await loadTracker();
    if (!live) return;
    if (!T) { el.innerHTML = String(noData()); return; }
    const p = T.byId.get(+arg);
    if (!p) {
      el.innerHTML = String(h`<div class="page below-top">${empty({ title: 'Player not found', text: 'He is not in your PFF files.', action: '<a class="btn small" href="#players">Search players</a>' })}</div>`);
      return;
    }
    const [seasons, past] = await Promise.all([history(p, T), loadDrafts()]);
    if (live) draw(el, D, T, p, seasons, offs, past);
  })().catch(e => {
    console.error(e);
    if (live) el.innerHTML = String(h`<div class="page below-top">${empty({ title: 'His history could not be read', text: `${e.message}. Open the tracker again to rebuild it.` })}</div>`);
  });
  return () => { live = false; offs.forEach(f => f()); };
}

const years = born => (/^\d{4}-/.test(born) ? Math.floor((Date.now() - new Date(born)) / 31556952000) : null);

function draw(el, D, T, p, seasons, offs, past) {
  const w = homeOf(p), t = teamOf(T, w.lg, w.f), prospect = D.byId.get(T.prospectOf.get(p.id));
  document.title = `${p.name} · Players`;
  roomColors(el, t?.c1, t?.c2);
  const real = seasons.filter(s => !s.line.only);           // all-star games are listed, but never counted as a season
  const groups = Object.keys(T.meta.groups).filter(g => seasons.some(s => s.line.s[g] || s.line.w?.some(x => x[7][g])));
  // His own position's stats first, plain snap counts last
  const place = g => (g === mainGroup(p.pos) ? 0 : g === 'off' ? 2 : 1);
  groups.sort((a, b) => place(a) - place(b));
  let group = groups[0];
  const withGames = seasons.filter(s => s.line.w);
  let game = withGames[0];

  // His path: one stop per run of seasons at the same team
  const stops = [];
  for (const s of real.slice().reverse()) {
    for (const f of s.line.t) {
      const last = stops.at(-1);
      if (last && last.f === f && (last.lg === 'nfl') === (s.lg === 'nfl')) last.to = s.season;
      else stops.push({ lg: s.lg, f, from: s.season, to: s.season });
    }
  }
  const jersey = seasons.find(s => s.line.n)?.line.n;
  const stars = seasons.filter(s => s.line.star).map(s => `${teamOf(T, s.lg, s.line.star)?.name} (${s.season})`);
  const [status, day, source] = T.meta.decisions?.[p.id] ?? [], said = status && reported({ date: day, source });
  const nfl = real.filter(s => s.lg === 'nfl').length, col = new Set(real.filter(s => s.lg !== 'nfl').map(s => s.season)).size;
  // Where he was drafted, his age and size: known for NFL players. His photo covers the logo once it is there.
  const pick = past?.of(p), who = past?.person(p), age = years(who?.born);
  const entered = pick === 'none' ? (p.draft ? [`Undrafted in ${p.draft}`, 'signed as a free agent'] : 'Undrafted') : pick ? [`Drafted in ${pick.year}`, h`<a class="u" href="#players/drafts" data-draft="${pick.year}">${pickText(pick)}</a>, ${teamArt(pick.team).nick}`]
    : p.draft && nfl ? `Entered the NFL in ${p.draft}` : '';
  el.innerHTML = String(h`<header class="sh-hero tk-hero">
      ${prospect ? h`<div class="sh-photo">${face(prospect, 'cut')}</div>` : h`<div class="tk-mark">${mark(T, w.lg, w.f, 190)}</div>${who?.photo ? h`<div class="sh-photo">${face({ id: `pff${p.id}`, headshot: who.photo }, 'cut')}</div>` : ''}`}
      <div class="sh-in page"><p class="label">${posLabel(p.pos)} · ${t?.name ?? ''}</p><h2 class="wide">${p.name}</h2>
        ${facts([jersey ? `#${String(jersey).replace(/^\D*0*(?=\d)/, '')}` : '', col ? plural(col, 'college season') : '', nfl ? plural(nfl, 'NFL season') : '', entered, age && ['Age', age], who?.height && who.weight ? size(who) : '',
          said ? ['2027 draft', h`<span title="${said}">${status === 'in' ? 'Enters' : 'Plays on in college'}</span>`] : '', nextFact(D, prospect)].filter(Boolean))}
        <div class="actions">${followBtn(p.id, p.name)}${cmpBtn(p.id, p.name)}${prospect ? h`<a class="btn small glass" href="#player/${prospect.id}">2027 draft page</a>` : ''}${exportBtn('glass')}<a class="btn small glass" href="#players">All players</a></div></div></header>
    <div class="page tk-hist">
      <section><h3>Where he played</h3><ol class="tk-path">${stops.map(s => h`<li>${mark(T, s.lg, s.f, 40)}<span><b>${teamOf(T, s.lg, s.f)?.name ?? 'Unknown'}</b><small>${s.from === s.to ? s.from : `${s.from}-${s.to}`} · ${LEVELS[s.lg]}</small></span></li>`)}</ol>
        ${said ? h`<p class="note">${status === 'in' ? 'He enters the 2027 draft' : 'He plays another college season and is not in the 2027 draft'}. ${said}.</p>` : ''}
        ${stars.length ? h`<p class="note">All-star games: ${stars.join(', ')}. PFF adds the all-star game to that season's totals.</p>` : ''}</section>
      <div class="tk-groups"></div>
      <section><h3>Season by season</h3><div class="tbl" id="tkSeasons"></div><p class="note">${src('published', 'PFF')} · The NFL and College rows add up the counting stats and work out the rates from them (computed). Hover a stat to see what it means.</p></section>
      <section><div class="tk-ghead"><h3>Game by game</h3><select class="select" id="tkYear" aria-label="Season">${withGames.map((s, i) => h`<option value="${i}">${s.season} · ${LEVELS[s.lg]} · ${names(T, s)}</option>`)}</select></div><div class="tbl" id="tkGames"></div></section>
    </div>`);

  const drawSeasons = () => {
    const cols = T.meta.groups[group].cols;
    const rows = seasons.filter(s => s.line.s[group]);
    const line = s => h`<tr class="${s.line.only ? 'tk-star' : ''}"><td class="l"><b>${s.season}</b></td><td class="l">${names(T, s)}${s.line.only ? ' (all-star game)' : ''}</td><td class="l">${LEVELS[s.lg]}</td><td class="l">${posLabel(s.line.pos)}</td><td>${s.line.g}</td>
      ${cols.map(([k, , , d], i) => h`<td>${cell(k, s.line.s[group][i], d)}</td>`)}</tr>`;
    const sum = (label, list) => {
      if (list.length < 2) return '';
      const v = totals(list.map(s => s.line.s[group]), cols, group);
      return h`<tr class="hi"><td class="l"><b>${label}</b></td><td class="l">${plural(new Set(list.map(s => s.season)).size, 'season')}</td><td></td><td></td><td>${list.reduce((a, s) => a + s.line.g, 0)}</td>${cols.map(([k, , , d], i) => h`<td>${v[i] == null ? '' : cell(k, v[i], d)}</td>`)}</tr>`;
    };
    const counted = rows.filter(s => !s.line.only);
    el.querySelector('#tkSeasons').innerHTML = String(rows.length ? h`<table><thead><tr><th class="l">Season</th><th class="l">Team</th><th class="l">Level</th><th class="l">Pos</th><th>G</th>${cols.map(c => h`<th data-tip="${group}.${c[0]}" data-tip-name="${c[2]}">${c[1]}</th>`)}</tr></thead>
      <tbody>${rows.map(line)}${sum('NFL', counted.filter(s => s.lg === 'nfl'))}${sum('College', counted.filter(s => s.lg !== 'nfl'))}</tbody></table>`
      : h`<p class="muted">No season totals for this.</p>`);
  };
  const drawGames = () => {
    const spec = T.meta.groups[group], cols = spec.game.map(k => spec.cols.find(c => c[0] === k)), box = el.querySelector('#tkGames');
    const rows = (game?.line.w ?? []).filter(x => x[7][group]);
    if (!cols.length) { box.innerHTML = String(h`<p class="muted">${spec.label} is kept by season only.</p>`); return; }
    box.innerHTML = String(rows.length ? h`<table><thead><tr><th class="l">Date</th><th class="l">Week</th><th class="l">Opponent</th><th class="l">Result</th>${cols.map(c => h`<th data-tip="${group}.${c[0]}" data-tip-name="${c[2]}">${c[1]}</th>`)}</tr></thead>
      <tbody>${rows.map(([wk, , opp, home, day, us, them, st]) => h`<tr><td class="l">${day ? date(day) : ''}</td><td class="l">${weekLabel(game.lg, wk)}</td>
        <td class="l"><span class="tk-opp">${opp ? mark(T, game.lg, opp, 24) : ''}${opp ? `${home ? 'vs' : 'at'} ${teamOf(T, game.lg, opp)?.name ?? 'Unknown'}` : 'Unknown'}</span></td><td class="l">${result(us, them)}</td>
        ${cols.map(([k, , , d], i) => h`<td>${cell(k, st[group][i], d)}</td>`)}</tr>`)}</tbody></table>`
      : h`<p class="muted">No ${spec.label.toLowerCase()} in ${game ? `the ${game.season} games` : 'any game'}.</p>`);
  };
  el.querySelector('.tk-groups').append(chips(groups.map(g => ({ value: g, label: T.meta.groups[g].label })), group, v => { group = v; drawSeasons(); drawGames(); }, 'Stats'));
  const year = el.querySelector('#tkYear');
  year.hidden = !withGames.length;
  year.addEventListener('change', () => { game = withGames[+year.value]; drawGames(); });
  offs.push(wireFollow(el, T), on(el, 'click', '[data-draft]', (e, a) => openDraft(a.dataset.draft)), on(el, 'click', '[data-export]', () => save(fileName(p.name, 'history'), historyFile(T, p, seasons, groups), `${p.name}'s history`)));
  initCompareBar(T);
  drawSeasons(); drawGames();
}
