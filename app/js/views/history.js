// One player's full history (#history/PFF_ID): where he played, every season by stat group, and one season up close (views/history-season.js).
import { h, on } from '../ui/dom.js';
import { chips, empty, facts, src } from '../ui/parts.js';
import { plural, reported, size } from '../ui/fmt.js';
import { face } from '../ui/face.js';
import { roomColors, teamArt } from '../ui/art.js';
import { loadTracker, history, mainGroup, posLabel, totals, LEVELS } from '../tracker.js';
import { loadDrafts, pickText } from '../past-drafts.js';
import { loadCombine } from '../combine.js';
import { mark, cell, teamOf, homeOf, teamLink } from '../ui/tracker-parts.js';
import { nextFact } from '../ui/game-parts.js';
import { combineBlock } from '../ui/combine-parts.js';
import { cmpBtn, initCompareBar } from '../ui/compare-bar.js';
import { historyFile, fileName } from '../export.js';
import { exportBtn, save } from '../ui/export.js';
import { store } from '../store.js';
import { followBtn, wireFollow, noData, openDraft, openCombine } from './players.js';
import { upClose } from './history-season.js';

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
    const [seasons, past, combine] = await Promise.all([history(p, T), loadDrafts(), loadCombine()]);
    if (live) draw(el, D, T, p, seasons, offs, past, combine?.of(p));
  })().catch(e => {
    console.error(e);
    if (live) el.innerHTML = String(h`<div class="page below-top">${empty({ title: 'His history could not be read', text: `${e.message}. Open the tracker again to rebuild it.` })}</div>`);
  });
  return () => { live = false; offs.forEach(f => f()); };
}

const years = born => (/^\d{4}-/.test(born) ? Math.floor((Date.now() - new Date(born)) / 31556952000) : null);

function draw(el, D, T, p, seasons, offs, past, tested) {
  const w = homeOf(p), t = teamOf(T, w.lg, w.f), prospect = D.byId.get(T.prospectOf.get(p.id));
  document.title = `${p.name} · Players`;
  roomColors(el, t?.c1, t?.c2);
  const real = seasons.filter(s => !s.line.only);           // all-star games are listed, but never counted as a season
  const groups = Object.keys(T.meta.groups).filter(g => seasons.some(s => s.line.s[g] || s.line.w?.some(x => x[7][g])));
  // His own position's stats first, plain snap counts last
  const place = g => (g === mainGroup(p.pos) ? 0 : g === 'off' ? 2 : 1);
  groups.sort((a, b) => place(a) - place(b));
  let group = groups[0];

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
      <div class="sh-in page"><p class="label">${posLabel(p.pos)} · ${t?.name ?? ''}</p><h1 class="wide">${p.name}</h1>
        ${facts([jersey ? `#${String(jersey).replace(/^\D*0*(?=\d)/, '')}` : '', col ? plural(col, 'college season') : '', nfl ? plural(nfl, 'NFL season') : '', entered, age && ['Age', age], who?.height && who.weight ? size(who) : '',
          said ? ['2027 draft', h`<span title="${said}">${status === 'in' ? 'Enters' : 'Plays on in college'}</span>`] : '', nextFact(D, prospect)].filter(Boolean))}
        <div class="actions">${followBtn(p.id, p.name)}${cmpBtn(p.id, p.name)}${prospect ? h`<a class="btn small glass" href="#player/${prospect.id}">2027 draft page</a>` : ''}${exportBtn('glass')}<a class="btn small glass" href="#players">All players</a></div></div></header>
    <div class="page tk-hist">
      <section><h3>Where he played</h3><ol class="tk-path">${stops.map(s => h`<li>${teamLink(T, s.lg, s.to, s.f, h`${mark(T, s.lg, s.f, 40)}<span><b>${teamOf(T, s.lg, s.f)?.name ?? 'Unknown'}</b><small>${s.from === s.to ? s.from : `${s.from}-${s.to}`} · ${LEVELS[s.lg]}</small></span>`)}</li>`)}</ol>
        ${said ? h`<p class="note">${status === 'in' ? 'He enters the 2027 draft' : 'He plays another college season and is not in the 2027 draft'}. ${said}.</p>` : ''}
        ${stars.length ? h`<p class="note">All-star games: ${stars.join(', ')}. PFF adds the all-star game to that season's totals.</p>` : ''}</section>
      <section class="tk-note"><h3><label for="tkNote">My note</label> <span class="tk-kept" aria-live="polite"></span></h3><textarea class="input" id="tkNote" rows="${Math.min(10, Math.max(2, store.noteOn(p.id).split('\n').length + 1))}" placeholder="What you see on film, questions to check…">${store.noteOn(p.id)}</textarea></section>
      ${tested ? combineBlock(tested) : ''}
      <div class="tk-groups"></div>
      <section><h3>Season by season</h3><div class="tbl" id="tkSeasons"></div><p class="note">${src('published', 'PFF')} · The NFL and College rows add up the counting stats and work out the rates from them (computed). Hover a stat to see what it means, click a season to see it up close.</p></section>
      <div class="tk-close"></div>
    </div>`);

  const drawSeasons = () => {
    const cols = T.meta.groups[group].cols;
    const rows = seasons.filter(s => s.line.s[group]);
    const line = s => h`<tr class="${s.line.only ? 'tk-star' : ''}"><td class="l"><button type="button" class="tk-year" data-season="${s.lg}${s.season}" title="See ${s.season} up close">${s.season}</button></td><td class="l">${s.line.t.map((f, i) => h`${i ? ', ' : ''}${teamLink(T, s.lg, s.season, f, h`<b>${teamOf(T, s.lg, f)?.name ?? 'Unknown'}</b>`)}`)}${s.line.only ? ' (all-star game)' : ''}</td><td class="l">${LEVELS[s.lg]}</td><td class="l">${posLabel(s.line.pos)}</td><td>${s.line.g}</td>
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
  const close = upClose(el.querySelector('.tk-close'), { T, D, p, past, seasons, names });
  el.querySelector('.tk-groups').append(chips(groups.map(g => ({ value: g, label: T.meta.groups[g].label })), group, v => { group = v; drawSeasons(); close.group(v); }, 'Stats'));
  offs.push(close.stop, wireFollow(el, T), on(el, 'click', '[data-season]', (e, b) => close.season(seasons.find(s => `${s.lg}${s.season}` === b.dataset.season))), on(el, 'click', '[data-draft]', (e, a) => openDraft(a.dataset.draft)), on(el, 'click', '[data-combine]', (e, a) => openCombine(a.dataset.combine)), on(el, 'click', '[data-export]', () => save(fileName(p.name, 'history'), historyFile(T, p, seasons, groups, tested, store.noteOn(p.id)), `${p.name}'s history`)));
  // Your note is saved while you write
  const note = el.querySelector('#tkNote'), kept = el.querySelector('.tk-kept');
  let timer = null;
  const keepNote = () => { clearTimeout(timer); timer = null; store.setNoteOn(p.id, note.value); kept.textContent = note.value.trim() ? 'Saved' : ''; };
  // Back from his notebook, which opens above this page, or from another window: the note may have changed there
  const again = () => { if (!timer) note.value = store.noteOn(p.id); }, leave = () => { if (timer) keepNote(); };
  for (const [what, f] of [['hashchange', again], ['storage', again], ['pagehide', leave]]) { window.addEventListener(what, f); offs.push(() => window.removeEventListener(what, f)); }
  offs.push(on(el, 'input', '#tkNote', () => { kept.textContent = 'Saving…'; clearTimeout(timer); timer = setTimeout(keepNote, 500); }), on(el, 'change', '#tkNote', keepNote), leave);
  initCompareBar(T);
  drawSeasons(); close.group(group);
}
