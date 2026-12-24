// Players (#players): search every player in the user's PFF files, search by stats, and follow players week to week.
// Tabs: #players (names), #players/stats, #players/following. #compare (views/compare.js) shares the row of tabs.
import { h, on, icon } from '../ui/dom.js';
import { seg, empty, src } from '../ui/parts.js';
import { int, dateLong, date, plural } from '../ui/fmt.js';
import { loadTracker, search, near, leaders, applyFilters, sortRows, history, seasonsOf, mainGroup, posLabel, weekLabel, result,
  whereTest, conferences, confOf, confLabel, LEVELS, LGS, POS_LIST, START, lowGood } from '../tracker.js';
import { mark, homeOf, head, span, levelText, cell, teamOf } from '../ui/tracker-parts.js';
import { cmpBtn, initCompareBar } from '../ui/compare-bar.js';
import { playersFile, statsFile, fileName } from '../export.js';
import { exportBtn, save } from '../ui/export.js';
import { store } from '../store.js';
import { tracker } from '../platform.js';

const PAGE = 60;
const state = { q: '', pos: '', level: 'college', season: '', school: '', conf: '',
  group: 'rec', lgs: 'fbs', years: '', spos: '', sschool: '', sconf: '', conds: null, sort: null, dir: -1 };
// The filters live as long as the tab, so a reload keeps them
try { Object.assign(state, JSON.parse(sessionStorage.getItem('md27.players') ?? '{}')); } catch (e) { /* private window */ }
const keep = () => { try { sessionStorage.setItem('md27.players', JSON.stringify(state)); } catch (e) { /* private window */ } };
const TABS = [['names', 'Find a player'], ['stats', 'Search by stats'], ['compare', 'Side by side'], ['following', 'Following']];
const HREF = { names: '#players', compare: '#compare' };
export const tabs = active => seg(TABS.map(([value, label]) => ({ value, label: value === 'following' ? `${label} (${store.get().follow.length})` : label })), active,
  v => { location.hash = HREF[v] ?? `#players/${v}`; }, 'Ways to look');
const option = (v, label, cur) => h`<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${label}</option>`;
const LEVEL = [['', 'All'], ['college', 'College'], ['fbs', 'FBS'], ['fcs', 'FCS'], ['nfl', 'NFL']];
// The conferences of that level and season. A choice that did not exist then falls back to all.
function confOptions(T, level, season, key) {
  const got = Object.entries(conferences(T, LGS[level], season)), opts = list => list.map(c => option(c, confLabel(c), state[key]));
  if (!got.some(([, list]) => list.includes(state[key]))) state[key] = '';
  return h`${option('', 'All', state[key])}${got.length > 1 ? got.map(([lg, list]) => h`<optgroup label="${LEVELS[lg]}">${opts(list)}</optgroup>`) : opts(got[0]?.[1] ?? [])}`;
}
const teamField = key => h`<label><span class="label">Team</span><input class="input" type="search" data-k="${key}" value="${state[key]}" placeholder="Any team" autocomplete="off" spellcheck="false"></label>`;
const confField = (T, level, season, key) => h`<label><span class="label" data-tip="conference filter">Conference</span><select class="select" data-k="${key}">${confOptions(T, level, season, key)}</select></label>`;
const bar = () => h`<div class="tk-bar"><p class="note tk-count" role="status"></p>${exportBtn()}</div>`;
const facts = list => list.filter(([, v]) => v);

export const followBtn = (id, name) => {
  const yes = store.follows(id);
  return h`<button type="button" class="btn small ${yes ? 'primary' : 'ghost'} tk-follow" data-follow="${id}" aria-pressed="${String(yes)}" aria-label="${yes ? 'Stop following' : 'Follow'} ${name}">${icon(yes ? 'check' : 'plus')}${yes ? 'Following' : 'Follow'}</button>`;
};
export const wireFollow = (el, T, after) => on(el, 'click', '[data-follow]', (e, b) => {
  e.preventDefault();
  const id = +b.dataset.follow;
  store.toggleFollow(id);
  if (after) after(id); else b.outerHTML = String(followBtn(id, T.byId.get(id)?.name ?? 'this player'));
});

export function noData() {
  return h`<div class="page below-top"><div class="screen-head"><p class="label">Player tracker</p><h1 class="screen-title">Players</h1></div>
    <div class="surface">${tracker ? empty({ title: 'Your PFF files come first', text: `Player Tracker reads them in ${tracker.folder}. That takes about two minutes the first time, and this page then opens by itself.`, iconName: 'search' })
      : empty({ title: 'No player history on this computer yet', text: 'The history is built from PFF files and never leaves the computer they are on. The Player Tracker app for the Mac shows it.', iconName: 'search' })}</div>
    <pff-update></pff-update></div>`;
}

export function view(el, D, arg) {
  let live = true, off = [];
  el.innerHTML = String(h`<div class="page below-top"><p class="muted">Loading every player…</p></div>`);
  loadTracker().then(T => {
    if (!live) return;
    if (!T) { el.innerHTML = String(noData()); return; }
    const tab = ['stats', 'following'].includes(arg) ? arg : 'names';
    const newest = T.meta.seasons.reduce((a, s) => (s.through > a ? s.through : a), '');
    const college = T.index.filter(p => p.fbs.length || p.fcs.length).length;
    const ys = lg => T.meta.seasons.filter(s => lg.includes(s.lg)).map(s => s.season);
    el.innerHTML = String(h`<div class="page below-top">
      <div class="screen-head"><p class="label">Player tracker</p><h1 class="screen-title">Players</h1>
        <p class="lede">${int(college)} college players since ${Math.min(...ys(['fbs', 'fcs']))}, and every NFL player since ${Math.min(...ys(['nfl']))}. Games through ${dateLong(newest)}.</p>
        <p class="note">${src('published', 'Grades and stats: PFF, from your files')}</p><pff-update></pff-update></div>
      <div class="tk-tabs"></div><div class="tk-body"></div></div>`);
    el.querySelector('.tk-tabs').append(tabs(tab));
    initCompareBar(T);
    const body = el.querySelector('.tk-body');
    off.push(({ names, stats, following })[tab](body, T, () => live) ?? (() => {}));
  });
  return () => { live = false; off.forEach(f => f()); };
}

// ---------- names ----------
function names(el, T) {
  const years = [...new Set(T.meta.seasons.map(s => s.season))].sort((a, b) => b - a);
  el.innerHTML = String(h`<div class="surface tk-filters">
      <label class="tk-q"><span class="label">Name</span><input class="input" type="search" data-k="q" value="${state.q}" placeholder="Any player, such as smith ohio state" autocomplete="off" spellcheck="false"></label>
      <label><span class="label">Position</span><select class="select" data-k="pos">${option('', 'All', state.pos)}${POS_LIST.map(p => option(p, posLabel(p), state.pos))}</select></label>
      <label><span class="label">Level</span><select class="select" data-k="level">${LEVEL.map(([v, l]) => option(v, l, state.level))}</select></label>
      <label><span class="label">Played in</span><select class="select" data-k="season">${option('', 'Any season', state.season)}${years.map(y => option(y, y, state.season))}</select></label>
      ${teamField('school')}${confField(T, state.level, state.season, 'conf')}
    </div>${bar()}<div class="tk-list"></div>`);
  let shown = PAGE, timer = null, hits = [];
  // Nothing found: say where the player or team is, if the filters are what hides him
  const none = () => {
    const all = search(T.index, { q: state.q }).length, team = state.q && !state.school ? search(T.index, { ...state, q: '', school: state.q }, T.meta.teams).length : 0;
    const act = all ? h`<button type="button" class="btn small" data-wide>Show ${plural(all, 'match', 'matches')} without the filters</button>`
      : team ? h`<button type="button" class="btn small" data-team>Show players from "${state.q}"</button>`
      : h`${near(T.index, state.q).map(p => h`<a class="btn small ghost" href="#history/${p.id}">${p.name}, ${p.school || p.nflName}</a>`)}`;
    return empty({ title: 'No player matches', text: all ? 'Your filters hide him.' : team ? 'That looks like a team.' : String(act) ? 'Did you mean one of these?' : 'Try fewer letters, or clear the filters.', iconName: 'search', action: String(act) });
  };
  const confs = () => { el.querySelector('[data-k="conf"]').innerHTML = String(confOptions(T, state.level, state.season, 'conf')); };
  const refill = patch => { Object.assign(state, patch); shown = PAGE; confs(); el.querySelectorAll('[data-k]').forEach(x => { x.value = state[x.dataset.k]; }); draw(); };
  const draw = () => {
    keep();
    hits = search(T.index, state, T.meta.teams);
    el.querySelector('[data-export]').disabled = !hits.length;
    el.querySelector('.tk-count').textContent = `${plural(hits.length, 'player')}. ${state.q ? 'Best name match first, then most snaps.' : 'Most snaps first.'}`;
    el.querySelector('.tk-list').innerHTML = String(hits.length ? h`${hits.slice(0, shown).map(p => {
      const w = homeOf(p);
      return h`<div class="tk-row"><a href="#history/${p.id}">${mark(T, w.lg, w.f, 38)}<span class="tk-name"><b>${p.name}</b><small>${head(p)}</small></span>
        <span class="tk-c"><small>Seasons</small>${span(p)}</span><span class="tk-c hide-s"><small>Level</small>${levelText(p)}</span><span class="tk-c hide-s"><small>Snaps</small>${int(p.snaps)}</span>
        <span class="tk-c"><small>Latest grade</small>${cell('grade', p.grade, 1)}</span></a><span class="tk-acts">${cmpBtn(p.id, p.name)}${followBtn(p.id, p.name)}</span></div>`;
    })}${hits.length > shown ? h`<button type="button" class="btn small ghost tk-more" data-more>Show more</button>` : ''}`
      : none());
  };
  const change = (e, x) => { state[x.dataset.k] = x.value; if (['level', 'season'].includes(x.dataset.k)) confs(); shown = PAGE; clearTimeout(timer); timer = setTimeout(draw, 90); };
  const about = () => facts([['Name', state.q], ['Position', posLabel(state.pos)], ['Level', LEVEL.find(([v]) => v === state.level)[1]], ['Played in', state.season], ['Team', state.school], ['Conference', confLabel(state.conf)],
    ['Order', state.q ? 'Best name match first, then most snaps' : 'Most snaps first']]);
  const offs = [on(el, 'input', '[data-k]', change), on(el, 'click', '[data-more]', () => { shown += PAGE; draw(); }),
    on(el, 'click', '[data-export]', () => save(fileName('players', state.q, posLabel(state.pos), state.school, confLabel(state.conf), state.season), playersFile(T, hits, about()), plural(hits.length, 'player'))),
    on(el, 'click', '[data-wide]', () => refill({ pos: '', level: '', season: '', school: '', conf: '' })),
    on(el, 'click', '[data-team]', () => refill({ q: '', school: state.q })), wireFollow(el, T)];
  draw();
  if (matchMedia('(hover:hover)').matches) el.querySelector('[data-k="q"]').focus({ preventScroll: true });
  return () => { clearTimeout(timer); offs.forEach(f => f()); };
}

// ---------- stats ----------
function stats(el, T, alive) {
  const yearsFor = () => [...new Set(T.meta.seasons.filter(s => LGS[state.lgs].includes(s.lg)).map(s => s.season))].sort((a, b) => b - a);
  const reset = () => { const s = START[state.group]; state.conds = [{ key: s.min[0], op: 'min', value: s.min[1] }]; state.sort = s.sort; state.dir = lowGood(state.group, s.sort) ? 1 : -1; };
  if (!state.conds) reset();
  if (state.years === '') state.years = String(yearsFor()[0]);
  el.innerHTML = String(h`<div class="surface tk-filters"></div><div class="surface tk-conds"></div>${bar()}<div class="tbl tk-table"></div>`);
  const [filters, conds, top, table] = el.children, count = top.firstElementChild, out = top.lastElementChild;
  const offs = [];
  let rows = [], hits = [], shown = PAGE, run = 0, timer = null;
  const cols = () => T.meta.groups[state.group].cols;
  const season = () => (state.years === 'all' ? '' : state.years);
  const yearOptions = () => {
    const ys = yearsFor();
    if (state.years !== 'all' && !ys.includes(+state.years)) state.years = String(ys[0]);
    return h`${ys.map(y => option(y, y, state.years))}${option('all', `Every season (${ys.at(-1)}-${ys[0]})`, state.years)}`;
  };
  const drawFilters = () => {
    filters.innerHTML = String(h`<label><span class="label">Stats</span><select class="select" data-k="group">${Object.entries(T.meta.groups).map(([k, g]) => option(k, g.label, state.group))}</select></label>
      <label><span class="label">Level</span><select class="select" data-k="lgs">${[['fbs', 'FBS'], ['fcs', 'FCS'], ['college', 'All college'], ['nfl', 'NFL']].map(([v, l]) => option(v, l, state.lgs))}</select></label>
      <label><span class="label">Season</span><select class="select" data-k="years">${yearOptions()}</select></label>
      <label><span class="label">Position</span><select class="select" data-k="spos">${option('', 'All', state.spos)}${POS_LIST.map(p => option(p, posLabel(p), state.spos))}</select></label>
      ${teamField('sschool')}${confField(T, state.lgs, season(), 'sconf')}`);
  };
  const refresh = (key, html) => { filters.querySelector(`[data-k="${key}"]`).innerHTML = String(html); };
  const drawConds = () => {
    conds.innerHTML = String(h`${state.conds.map((c, i) => h`<div class="tk-cond"><select class="select" data-c="${i}" data-f="key" data-group="${state.group}" aria-label="Stat">${cols().map(k => option(k[0], k[2], c.key))}</select>
        <select class="select" data-c="${i}" data-f="op" aria-label="Compare">${option('min', 'at least', c.op)}${option('max', 'at most', c.op)}</select>
        <input class="input" type="number" step="any" data-c="${i}" data-f="value" value="${c.value}" aria-label="Value">
        <button type="button" class="btn small ghost" data-drop="${i}" aria-label="Remove this filter">${icon('close')}</button></div>`)}
      <button type="button" class="btn small ghost" data-add>${icon('plus')}Add a stat filter</button>`);
  };
  const draw = () => {
    keep();
    const there = whereTest(T.meta.teams, { school: state.sschool, conf: state.sconf });
    hits = sortRows(applyFilters(there ? rows.filter(r => there(r.lg, r.team, r.season)) : rows, state.conds, state.spos), state.sort, state.dir);
    out.disabled = !hits.length;
    count.textContent = `${plural(hits.length, 'player season')}. Click a column to sort by it.`;
    table.innerHTML = String(hits.length ? h`<table><thead><tr><th class="l">Player</th><th>Season</th><th>G</th>${cols().map(([k, s, n]) =>
      h`<th data-tip="${state.group}.${k}" data-tip-name="${n}" aria-sort="${k === state.sort ? (state.dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${k}">${s}${k === state.sort ? (state.dir < 0 ? ' ▼' : ' ▲') : ''}</button></th>`)}</tr></thead><tbody>
      ${hits.slice(0, shown).map((r, i) => {
        const p = T.byId.get(r.id), t = teamOf(T, r.lg, r.team), conf = r.lg === 'nfl' ? '' : confLabel(confOf(t, r.season)?.[1]);
        return h`<tr><td class="l"><div class="tk-pick"><a class="tk-who" href="#history/${r.id}"><i>${i + 1}</i>${mark(T, r.lg, r.team, 28)}<span><b>${p?.name ?? 'Unknown'}</b><small>${posLabel(r.pos)} · ${t?.name ?? ''}${conf ? ` · ${conf}` : ''}</small></span></a>${cmpBtn(r.id, `${p?.name ?? 'Unknown'}, ${r.season}`, { s: `${r.lg}${r.season}`, small: true })}</div></td>
          <td>${r.season}</td><td>${r.g}</td>${cols().map(([k, , , d]) => h`<td class="${k === state.sort ? 'on' : ''}">${cell(k, r.v[k], d)}</td>`)}</tr>`;
      })}</tbody></table>${hits.length > shown ? h`<button type="button" class="btn small ghost tk-more" data-more>Show more</button>` : ''}`
      : empty({ title: 'No player season matches', text: 'Loosen a stat filter or pick another season.', iconName: 'search' }));
  };
  const load = async () => {
    const my = ++run;
    count.textContent = 'Loading…'; out.disabled = true;
    const picks = T.meta.seasons.filter(s => LGS[state.lgs].includes(s.lg) && (state.years === 'all' || s.season === +state.years));
    try {
      const got = await leaders(T, state.group, picks);
      if (my !== run || !alive()) return;
      rows = got; shown = PAGE;
      draw();
    } catch (e) { if (my === run && alive()) count.textContent = `${e.message}. Open the tracker again to rebuild it.`; }
  };
  const about = () => {
    const name = k => cols().find(c => c[0] === k)[2];
    return facts([['Stats', T.meta.groups[state.group].label], ['Level', filters.querySelector('[data-k="lgs"]').selectedOptions[0].textContent], ['Season', filters.querySelector('[data-k="years"]').selectedOptions[0].textContent],
      ['Position', posLabel(state.spos)], ['Team', state.sschool], ['Conference', confLabel(state.sconf)], ['Stat filters', state.conds.filter(c => c.value !== '').map(c => `${name(c.key)} ${c.op === 'max' ? 'at most' : 'at least'} ${c.value}`).join('; ')],
      ['Sorted by', `${name(state.sort)}, ${state.dir > 0 ? 'lowest' : 'highest'} first`]]);
  };
  offs.push(on(filters, 'input', '[data-k]', (e, x) => {
    const k = x.dataset.k;
    state[k] = x.value;
    if (k === 'group') { reset(); drawConds(); }
    if (k === 'lgs') refresh('years', yearOptions());
    if (k === 'lgs' || k === 'years') refresh('sconf', confOptions(T, state.lgs, season(), 'sconf'));
    if (['group', 'lgs', 'years'].includes(k)) load(); else { shown = PAGE; clearTimeout(timer); timer = setTimeout(draw, 90); }
  }), on(top, 'click', '[data-export]', () => save(fileName(T.meta.groups[state.group].label, state.lgs, state.years === 'all' ? 'all seasons' : state.years, posLabel(state.spos), state.sschool, confLabel(state.sconf)),
    statsFile(T, state.group, hits, about()), plural(hits.length, 'player season'))), on(conds, 'input', '[data-c]', (e, x) => {
    state.conds[+x.dataset.c][x.dataset.f] = x.value;
    shown = PAGE; clearTimeout(timer); timer = setTimeout(draw, 150);
  }), on(conds, 'click', '[data-drop]', (e, b) => { state.conds.splice(+b.dataset.drop, 1); drawConds(); draw(); }),
  on(conds, 'click', '[data-add]', () => { state.conds.push({ key: state.sort, op: 'min', value: '' }); drawConds(); }),
  on(table, 'click', '[data-sort]', (e, b) => {
    const k = b.dataset.sort;
    state.dir = k === state.sort ? -state.dir : lowGood(state.group, k) ? 1 : -1;
    state.sort = k; draw();
  }), on(table, 'click', '[data-more]', () => { shown += PAGE; draw(); }));
  drawFilters(); drawConds(); load();
  return () => { run++; clearTimeout(timer); offs.forEach(f => f()); };
}

// ---------- following ----------
function following(el, T, alive) {
  let list = [];
  const draw = async () => {
    list = store.get().follow.map(id => T.byId.get(id)).filter(Boolean);
    if (!list.length) {
      el.innerHTML = String(h`<div class="surface">${empty({ title: 'You follow no one yet', text: 'Press Follow on any player. His latest game shows here after each weekly update.', action: '<a class="btn small" href="#players">Find a player</a>', iconName: 'star' })}</div>`);
      return;
    }
    const rows = await Promise.all(list.map(async p => {
      try { return { p, s: (await history(p, T, seasonsOf(p).slice(0, 2))).find(s => s.line.w) }; } catch (e) { return { p }; }
    }));
    if (!alive()) return;
    el.innerHTML = String(h`${bar()}<div class="tk-list">${rows.map(({ p, s }) => {
      const w = homeOf(p), g = s?.line.w.at(-1);
      return h`<div class="tk-row"><a href="#history/${p.id}">${mark(T, w.lg, w.f, 38)}<span class="tk-name"><b>${p.name}</b><small>${head(p)}</small></span>
        <span class="tk-last">${g ? lastGame(T, p, s, g) : 'No games in his last two seasons'}</span></a><span class="tk-acts">${cmpBtn(p.id, p.name)}${followBtn(p.id, p.name)}</span></div>`;
    })}</div>`);
    el.querySelector('.tk-count').textContent = `You follow ${plural(list.length, 'player')}. The newest game of each is shown.`;
  };
  draw();
  const offs = [wireFollow(el, T, draw), on(el, 'click', '[data-export]', () => save(fileName('following'), playersFile(T, list), plural(list.length, 'player')))];
  return () => offs.forEach(f => f());
}

function lastGame(T, p, s, g) {
  const [w, , opp, home, day, us, them, st] = g;
  const grp = st[mainGroup(p.pos)] ? mainGroup(p.pos) : Object.keys(st).find(k => k !== 'off') ?? Object.keys(st)[0];
  const spec = T.meta.groups[grp], cols = spec.game.map(k => spec.cols.find(c => c[0] === k));
  return h`<small>${s.season} season, ${day ? date(day) : weekLabel(s.lg, w)} · ${home ? 'vs' : 'at'} ${teamOf(T, s.lg, opp)?.name ?? 'unknown'} · ${result(us, them)}</small>
    <span class="tk-mini">${cols.map((c, i) => [c, st[grp][i]]).filter(([, v]) => v != null).slice(0, 7).map(([c, v]) => h`<span data-tip="${grp}.${c[0]}" data-tip-name="${c[2]}"><small>${c[1]}</small>${cell(c[0], v, c[3])}</span>`)}</span>`;
}
