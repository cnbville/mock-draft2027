// Players (#players): search every player in the user's PFF files, search by stats, and follow players week to week.
// Tabs: #players (names), #players/stats, #players/latest, #players/drafts, #players/following. #compare (views/compare.js) and #watch (views/watch.js) share the row of tabs.
import { h, on, icon } from '../ui/dom.js';
import { seg, empty, src } from '../ui/parts.js';
import { int, num, ordinal, dateLong, date, plural, dash } from '../ui/fmt.js';
import { loadTracker, search, near, leaders, applyFilters, sortRows, history, seasonsOf, mainGroup, posLabel, weekLabel, result,
  singleGames, latest, whereTest, nthTest, NTH, conferences, confOf, confLabel, statOf, plays, LEVELS, LGS, POS_LIST, START, GAME_START, lowGood } from '../tracker.js';
import { isCount, unmarked, ranker } from '../compare.js';
import { profile } from '../similar.js';
import { againstLast, passing, valueOf, whenOf, WHEN } from '../changes.js';
import { careers, isAverage, CAREER_START } from '../careers.js';
import { mark, homeOf, head, span, levelText, cell, changeCell, tint, teamOf, didLine } from '../ui/tracker-parts.js';
import { address, newestOf } from '../team-season.js';
import { cmpBtn, initCompareBar } from '../ui/compare-bar.js';
import { playersFile, statsFile, careersFile, changesFile, gamesFile, latestFile, draftsFile, combineFile, fileName } from '../export.js';
import { loadCombine, TESTS, LOW, show } from '../combine.js';
import { loadDrafts, collegeGrades, fits, pickText, DRAFTED } from '../past-drafts.js';
import { logo, schoolLogo, teamArt } from '../ui/art.js';
import { exportBtn, save } from '../ui/export.js';
import { saveBtn, savedRow } from '../ui/saved-searches.js';
import { drawScatter } from '../ui/scatter.js';
import { TABS as SAVED } from '../searches.js';
import { newsCard } from '../ui/news-card.js';
import { norm } from '../names.js';
import { store } from '../store.js';
import { tracker } from '../platform.js';

const PAGE = 60;
const state = { q: '', list: '', pos: '', level: 'college', season: '', nth: '', school: '', conf: '', drafted: '', order: 'board',
  group: 'rec', slist: '', lgs: 'fbs', years: '', snth: '', spos: '', sschool: '', sconf: '', sdrafted: '', week: '', conds: null, sort: null, dir: -1, unit: 'all', other: null,
  view: '', cx: '', cy: '', cmark: 'class',
  llist: 'class', llgs: 'college', lweek: '', lpos: '', lsort: 'grade',
  dview: '', dyear: '', dround: '', dpos: '', dteam: '', dcollege: '', dsort: 'no', ddir: 1 };
// The filters live as long as the tab, so a reload keeps them
try { Object.assign(state, JSON.parse(sessionStorage.getItem('md27.players') ?? '{}')); } catch (e) { /* private window */ }
const keep = () => { try { sessionStorage.setItem('md27.players', JSON.stringify(state)); } catch (e) { /* private window */ } };
const followed = () => `Following (${store.get().follow.length})`;
const TABS = [['names', 'Find a player'], ['stats', 'Search by stats'], ['latest', 'Latest games'], ['watch', 'Games to watch'], ['drafts', 'Past drafts'], ['compare', 'Side by side'], ['following', 'Following']];
const HREF = { names: '#players', compare: '#compare', watch: '#watch' };
export const tabs = active => seg(TABS.map(([value, label]) => ({ value, label: value === 'following' ? followed() : label })), active,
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
const draftField = key => h`<label><span class="label" data-tip="drafted filter">Drafted</span><select class="select" data-k="${key}">${DRAFTED.map(([v, l]) => option(v, l, state[key]))}</select></label>`;
const nthField = key => h`<label><span class="label" data-tip="experience filter">Experience</span><select class="select" data-k="${key}">${NTH.map(([v, l]) => option(v, l, state[key]))}</select></label>`;
const nthSaid = v => v && NTH.find(([x]) => x === v)[1];
const bar = extra => h`<div class="tk-bar"><p class="note tk-count" role="status"></p>${extra ?? ''}${exportBtn()}</div>`;
// Whose names to show, and the order they come in
const LISTS = [['', 'Everybody'], ['class', '2027 class'], ['mine', 'My Board'], ['follow', 'Following'], ['noted', 'With my note']];
const NOBODY = { mine: { title: 'My Board is empty', text: 'Press the star on any player of the 2027 class.' }, follow: { title: 'You follow no one yet', text: 'Press Follow on any player.' }, noted: { title: 'You have no notes yet', text: 'Write one on the page of any player.' } };
const noteLine = id => (store.noteOn(id) ? h`<small class="tk-said" title="${store.noteOn(id)}">${store.noteOn(id).split('\n')[0]}</small>` : '');
const listField = key => h`<label><span class="label">Show</span><select class="select" data-k="${key}">${LISTS.map(([v, l]) => option(v, l, state[key]))}</select></label>`;
const SURE = 200;       // career snaps before a latest grade says much
const ORDER = [['board', '2027 board', '2027 class by its place on the board first, then the newest season and the most snaps.'], ['snaps', 'Career snaps', 'Most career snaps first.'],
  ['grade', 'Latest grade', `Best latest grade first. Players with fewer than ${SURE} career snaps come last.`], ['name', 'Name', 'By last name, A to Z.']];
const last = p => p.n.replace(/ (jr|sr|ii|iii|iv|v)$/, '').split(' ').at(-1);
const orders = at => ({ board: (a, b) => (at(a.id) ?? 1e4) - (at(b.id) ?? 1e4) || b.last - a.last || b.snaps - a.snaps, snaps: (a, b) => b.snaps - a.snaps,
  grade: (a, b) => (b.snaps >= SURE) - (a.snaps >= SURE) || (b.grade ?? -1) - (a.grade ?? -1) || b.snaps - a.snaps, name: (a, b) => last(a).localeCompare(last(b)) || a.n.localeCompare(b.n) });
// at(id): his place on the 2027 board, null when he is not in the class. on(key): the players of a list, null for everybody
function boardOf(T, D) {
  const at = id => D.byId.get(T.prospectOf.get(id))?.board_rank ?? null;
  const on = key => (key === 'class' ? { has: id => at(id) != null } : key === 'mine' ? new Set(store.get().board.map(p => +T.links[p])) : key === 'follow' ? new Set(store.get().follow) : key === 'noted' ? store.noted() : null);
  return { at, on };
}
// "Show more" goes away with the click, so the keyboard goes on with the first new row
const firstNew = (el, from) => el.querySelectorAll('.tk-row, tbody tr')[from]?.querySelector('a, button')?.focus({ preventScroll: true });
const facts = list => list.filter(([, v]) => v);
const days = (a, b) => (a === b ? date(a) : a.slice(0, 7) === b.slice(0, 7) ? `${date(a)}-${+b.slice(8, 10)}` : `${date(a)} to ${date(b)}`);
const drafted = past => past && (p => { const k = past.of(p); return k === 'none' ? [null, null, 'Undrafted'] : k ? [k.round, k.no || null, teamArt(k.team).name] : [null, null, null]; });
const ANY = { list: '', pos: '', level: '', season: '', nth: '', school: '', conf: '', drafted: '' };
// The next visit to Find a player looks for this name among everybody
export const openNames = q => { Object.assign(state, { q, ...ANY }); keep(); };
// The same for everybody who ever played for a team
export const openTeam = (school, level) => { Object.assign(state, { q: '', ...ANY, school, level }); keep(); };
// The next visit to Past drafts opens that year's draft
// The 2027 class at one position of the board, with PFF's numbers as percentiles in Search by stats
const NUMBERS = { QB: ['pass', 'QB'], RB: ['rush', 'HB'], WR: ['rec', 'WR'], TE: ['rec', 'TE'], OT: ['block', 'T'], IOL: ['block', 'IOL'], EDGE: ['def', 'ED'], DT: ['def', 'DI'], LB: ['def', 'LB'], CB: ['def', 'CB'], S: ['def', 'S'], K: ['kick', 'K'], P: ['punt', 'P'], LS: ['st', 'LS'] };
export const openClass = g => {
  const [group, spos] = NUMBERS[g], { sort } = START[group];
  Object.assign(state, { group, spos, slist: 'class', lgs: 'college', years: '', snth: '', sschool: '', sconf: '', sdrafted: '', week: '', unit: 'all', conds: [], sort, dir: lowGood(group, sort) ? 1 : -1, other: null, view: 'pct', cx: '', cy: '', cmark: 'mine' });
  keep();
};
export const openDraft = year => { Object.assign(state, { dview: '', dyear: String(year), dround: '', dpos: '', dteam: '', dcollege: '', dsort: 'no', ddir: 1 }); keep(); };
// The same for that year's combine
export const openCombine = year => { openDraft(year); state.dview = 'combine'; keep(); };
const slot = k => (!k ? h`<span class="nil">${dash}</span>` : k === 'none' ? 'Undrafted' : h`<span title="${pickText(k)}, ${teamArt(k.team).name}">${k.year}, ${k.no ? `No. ${k.no}` : `round ${k.round}`}</span>`);

export const followBtn = (id, name) => {
  const yes = store.follows(id);
  return h`<button type="button" class="btn small ${yes ? 'primary' : 'ghost'} tk-follow" data-follow="${id}" aria-pressed="${String(yes)}" aria-label="${yes ? 'Stop following' : 'Follow'} ${name}">${icon(yes ? 'check' : 'plus')}${yes ? 'Following' : 'Follow'}</button>`;
};
export const wireFollow = (el, T, after) => on(el, 'click', '[data-follow]', (e, b) => {
  e.preventDefault();
  const id = +b.dataset.follow;
  store.toggleFollow(id);
  for (const t of document.querySelectorAll('.tk-tabs [data-v="following"]')) t.textContent = followed();
  if (after) after(id); else b.outerHTML = String(followBtn(id, T.byId.get(id)?.name ?? 'this player'));
});

export function noData() {
  return h`<div class="page below-top"><div class="screen-head"><p class="label">Player tracker</p><h1 class="screen-title">Players</h1></div>
    <div class="surface">${tracker ? empty({ title: 'Your PFF files come first', text: `Player Tracker reads them in ${tracker.folder}.`, iconName: 'search' })
      : empty({ title: 'No player history on this computer yet', text: 'The history is built from PFF files and never leaves the computer they are on. The Player Tracker app for the Mac shows it.', iconName: 'search' })}</div>
    <pff-update first></pff-update></div>`;
}

export function view(el, D, arg) {
  let live = true, off = [];
  el.innerHTML = String(h`<div class="page below-top"><p class="muted">Loading every player…</p></div>`);
  Promise.all([loadTracker(), loadDrafts()]).then(([T, past]) => {
    if (!live) return;
    if (!T) { el.innerHTML = String(noData()); return; }
    const tab = ['stats', 'latest', 'drafts', 'following'].includes(arg) ? arg : 'names';
    const newest = T.meta.seasons.reduce((a, s) => (s.through > a ? s.through : a), '');
    const college = T.index.filter(p => p.fbs.length || p.fcs.length).length;
    const ys = lg => T.meta.seasons.filter(s => lg.includes(s.lg)).map(s => s.season);
    el.innerHTML = String(h`<div class="page below-top">
      <div class="screen-head"><p class="label">Player tracker</p><h1 class="screen-title">Players</h1>
        <p class="lede">${int(college)} college players since ${Math.min(...ys(['fbs', 'fcs']))}, and every NFL player since ${Math.min(...ys(['nfl']))}.${newest ? ` Games through ${dateLong(newest)}.` : ''}</p>
        <p class="note">${src('published', 'Grades and stats: PFF, from your files')}</p><pff-update></pff-update></div>${newsCard(D, T)}
      <div class="tk-tabs"></div><div class="tk-saved" hidden></div><div class="tk-body"></div></div>`);
    el.querySelector('.tk-tabs').append(tabs(tab));
    initCompareBar(T);
    const body = el.querySelector('.tk-body');
    let close = null;
    const saved = SAVED.includes(tab) ? savedRow(el.querySelector('.tk-saved'), T, tab, state, () => { close(); open(); }) : null;
    const open = () => { close = ({ names, stats, latest: games, drafts, following })[tab](body, T, () => live, past, boardOf(T, D), saved) ?? (() => {}); };
    open();
    off.push(() => close(), () => saved?.close());
  });
  return () => { live = false; off.forEach(f => f()); };
}

// ---------- names ----------
function names(el, T, alive, past, board, saved) {
  const years = [...new Set(T.meta.seasons.map(s => s.season))].sort((a, b) => b - a);
  el.innerHTML = String(h`<div class="surface tk-filters">
      <label class="tk-q"><span class="label">Name</span><input class="input" type="search" data-k="q" value="${state.q}" placeholder="Any player, such as smith ohio state" autocomplete="off" spellcheck="false"></label>
      ${listField('list')}
      <label><span class="label">Position</span><select class="select" data-k="pos">${option('', 'All', state.pos)}${POS_LIST.map(p => option(p, posLabel(p), state.pos))}</select></label>
      <label><span class="label">Level</span><select class="select" data-k="level">${LEVEL.map(([v, l]) => option(v, l, state.level))}</select></label>
      <label><span class="label">Played in</span><select class="select" data-k="season">${option('', 'Any season', state.season)}${years.map(y => option(y, y, state.season))}</select></label>
      ${nthField('nth')}${teamField('school')}${confField(T, state.level, state.season, 'conf')}${past ? draftField('drafted') : ''}
      <label><span class="label">Order</span><select class="select" data-k="order">${ORDER.map(([v, l]) => option(v, l, state.order))}</select></label>
    </div>${bar(h`<span data-teams></span>${saveBtn()}`)}<div class="tk-list"></div>`);
  const order = orders(board.at), says = () => ORDER.find(([v]) => v === state.order)[2];
  let shown = PAGE, timer = null, hits = [];
  // Nothing found: say where the player or team is, if the filters are what hides him
  const none = () => {
    const all = search(T.index, { q: state.q }).length, team = state.q && !state.school ? found({ ...state, q: '', school: state.q }).length : 0;
    const act = all ? h`<button type="button" class="btn small" data-wide>Show ${plural(all, 'match', 'matches')} without the filters</button>`
      : team ? h`<button type="button" class="btn small" data-team>Show players from "${state.q}"</button>`
      : h`${near(T.index, state.q).map(p => h`<a class="btn small ghost" href="#history/${p.id}">${p.name}, ${p.school || p.nflName}</a>`)}`;
    if (!state.q && NOBODY[state.list] && !board.on(state.list).size) return empty({ ...NOBODY[state.list], iconName: 'star' });
    return empty({ title: 'No player matches', text: all ? 'Your filters hide him.' : team ? 'That looks like a team.' : String(act) ? 'Did you mean one of these?' : 'Try fewer letters, or clear the filters.', iconName: 'search', action: String(act) });
  };
  const confs = () => { el.querySelector('[data-k="conf"]').innerHTML = String(confOptions(T, state.level, state.season, 'conf')); };
  const refill = patch => { Object.assign(state, patch); shown = PAGE; confs(); el.querySelectorAll('[data-k]').forEach(x => { x.value = state[x.dataset.k]; }); draw(); };
  const found = o => {
    const only = board.on(o.list), nth = nthTest(T.meta.seasons, o.nth), lg = o.level === 'nfl' ? 'nfl' : 'fbs';
    const all = search(only ? T.index.filter(p => only.has(p.id)) : T.index, o, T.meta.teams, order[o.order]);
    return (past && o.drafted) || nth ? all.filter(p => (!nth || nth(p, lg, o.season)) && (!past || fits(past.of(p), o.drafted))) : all;
  };
  // A whole team's name in the team field: its page is one click away
  const teamsNamed = () => (state.school ? ['ncaa', 'nfl'].filter(k => state.level === '' || (k === 'nfl') === (state.level === 'nfl')).map(k => newestOf(T, k, state.school)).filter(Boolean) : []);
  const draw = () => {
    keep(); saved.draw();
    hits = found(state);
    el.querySelector('[data-export]').disabled = !hits.length;
    el.querySelector('[data-teams]').innerHTML = String(h`${teamsNamed().map(t => h`<a class="btn small ghost" href="#roster/${address(t)}">${teamOf(T, t.lg, t.team).name}, season by season</a>`)}`);
    el.querySelector('.tk-count').textContent = `${plural(hits.length, 'player')}. ${state.q ? 'The best name matches come first. Within them: ' : ''}${state.q ? says().replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase()) : says()}`;
    el.querySelector('.tk-list').innerHTML = String(hits.length ? h`${hits.slice(0, shown).map(p => {
      const w = homeOf(p), no = board.at(p.id);
      return h`<div class="tk-row"><a href="#history/${p.id}">${mark(T, w.lg, w.f, 38)}<span class="tk-name"><b>${p.name}</b><small>${head(p)}</small>${noteLine(p.id)}</span>
        ${no ? h`<span class="tk-c tk-d" data-tip="board rank"><small>2027 board</small>No. ${no}</span>` : h`<span class="tk-c tk-d hide-s" data-tip="draft slot"><small>Drafted</small>${slot(past?.of(p))}</span>`}<span class="tk-c"><small>Seasons</small>${span(p)}</span><span class="tk-c hide-s"><small>Level</small>${levelText(p)}</span><span class="tk-c hide-s"><small>Snaps</small>${int(p.snaps)}</span>
        <span class="tk-c"><small>Latest grade</small>${cell('grade', p.grade, 1)}</span></a><span class="tk-acts">${cmpBtn(p.id, p.name)}${followBtn(p.id, p.name)}</span></div>`;
    })}${hits.length > shown ? h`<button type="button" class="btn small ghost tk-more" data-more>Show more</button>` : ''}`
      : none());
  };
  const change = (e, x) => { state[x.dataset.k] = x.value; if (['level', 'season'].includes(x.dataset.k)) confs(); shown = PAGE; clearTimeout(timer); timer = setTimeout(draw, 90); };
  const about = () => facts([['Name', state.q], ['Players', state.list && LISTS.find(([v]) => v === state.list)[1]], ['Position', posLabel(state.pos)], ['Level', LEVEL.find(([v]) => v === state.level)[1]], ['Played in', state.season], ['Experience', nthSaid(state.nth)], ['Team', state.school], ['Conference', confLabel(state.conf)], ['Drafted', state.drafted && DRAFTED.find(([v]) => v === state.drafted)[1]],
    ['Order', `${state.q ? 'Best name match first, then: ' : ''}${says()}`]]);
  const offs = [on(el, 'input', '[data-k]', change), on(el, 'click', '[data-savesearch]', () => saved.ask(about())), on(el, 'click', '[data-more]', () => { const from = shown; shown += PAGE; draw(); firstNew(el, from); }),
    on(el, 'click', '[data-export]', () => save(fileName('players', state.list && LISTS.find(([v]) => v === state.list)[1], state.q, posLabel(state.pos), state.school, confLabel(state.conf), state.season, nthSaid(state.nth)), playersFile(T, hits, about(), drafted(past), board.at, hits.some(p => store.noteOn(p.id)) ? store.noteOn : null), plural(hits.length, 'player'))),
    on(el, 'click', '[data-wide]', () => refill(ANY)),
    on(el, 'click', '[data-team]', () => refill({ q: '', school: state.q })), wireFollow(el, T)];
  draw();
  if (matchMedia('(hover:hover)').matches) el.querySelector('[data-k="q"]').focus({ preventScroll: true });
  return () => { clearTimeout(timer); offs.forEach(f => f()); };
}

// ---------- stats ----------
function stats(el, T, alive, past, board, saved) {
  const yearsFor = () => [...new Set(T.meta.seasons.filter(s => LGS[state.lgs].includes(s.lg)).map(s => s.season))].sort((a, b) => b - a);
  const single = () => state.unit === 'game', diff = () => state.unit === 'diff', career = () => state.unit === 'career', kind = () => (single() ? 'game' : career() ? 'career' : 'season');
  const start = () => (single() ? GAME_START : career() ? CAREER_START : START)[state.group];
  const reset = () => { const s = start(); state.conds = [{ key: s.min[0], op: 'min', value: s.min[1] }]; state.sort = s.sort; state.dir = lowGood(state.group, s.sort) ? 1 : -1; };
  if (!state.conds) reset();
  if (state.years === '') state.years = String(yearsFor()[0]);
  el.innerHTML = String(h`<div class="surface tk-filters"></div><div class="surface tk-conds"></div>${bar(h`<div data-per></div><div data-view></div>${saveBtn()}`)}<p class="note tk-legend" hidden></p><div class="tbl tk-table"></div><div class="sc" hidden><div class="sc-top"></div><div class="sc-box"></div></div>`);
  const [filters, conds, top, legend, table, figure] = el.children, [axesRow, plot] = figure.children, count = top.firstElementChild, out = top.lastElementChild;
  // Single games and whole careers have their own stat filters and order: a season's 300 snaps say nothing about one game
  top.querySelector('[data-per]').append(seg([{ value: 'all', label: 'Totals' }, { value: 'per', label: 'Per game' }, { value: 'game', label: 'Single games' }, { value: 'career', label: 'Careers' }, { value: 'diff', label: 'Against last season' }], state.unit, v => {
    const was = kind(), turned = diff() !== (v === 'diff'), sets = { ...state.other, [was]: { conds: state.conds, sort: state.sort, dir: state.dir, years: state.years } };
    state.unit = v; drawViews();
    if (was === kind()) { if (turned) { drawConds(); load(); } else draw(); return; }
    const lost = single() && !GAME_START[state.group], set = lost ? null : sets[kind()];
    if (lost) Object.assign(state, { group: 'def', cx: '', cy: '' });
    Object.assign(state, { conds: set?.conds ?? null, other: lost ? null : sets });
    if (set) Object.assign(state, { sort: set.sort, dir: set.dir }); else reset();
    if (career()) state.years = set?.years ?? 'all'; else if (was === 'career') state.years = set?.years ?? sets.season?.years ?? sets.game?.years ?? String(yearsFor()[0]);      // careers start with everybody
    drawFilters(); drawConds(); load();
  }, 'Season totals, per game, single games, whole careers or against the season before'));
  // Percentiles are for whole seasons: against everybody at his position. A game or a change has none
  const colored = () => state.view === 'pct' && kind() === 'season' && !diff();
  const drawViews = () => {
    const ways = [['', 'Table'], ...(kind() !== 'season' || diff() ? [] : [['pct', 'Percentiles']]), ['chart', 'Chart']];
    top.querySelector('[data-view]').replaceChildren(seg(ways.map(([value, label]) => ({ value, label })), ways.some(([v]) => v === state.view) ? state.view : '', v => { state.view = v; draw(); }, 'Table, percentiles or chart'));
  };
  drawViews();
  const offs = [];
  let rows = [], hits = [], shown = PAGE, run = 0, timer = null, ranks = null;
  const cols = () => { const { cols: all, game } = T.meta.groups[state.group]; return single() ? game.map(k => all.find(c => c[0] === k)) : all; };
  // With percentiles: how much he played, then what says most at the position, and nothing that only shows a role
  const shownCols = () => {
    if (!colored()) return cols();
    const tells = profile(state.group, state.spos === 'IOL' ? 'G' : state.spos), { min, sort } = START[state.group];
    const first = [...new Set([min[0], sort, ...tells?.good ?? [], ...tells?.made ?? []])], all = cols().filter(c => c[0] === first[0] || !unmarked(state.group, c));
    return [...first.map(k => all.find(c => c[0] === k)).filter(Boolean), ...all.filter(c => !first.includes(c[0]))];
  };
  const rankOf = r => { const per = state.unit === 'per'; if (ranks?.rows !== rows || ranks.per !== per) ranks = { rows, per, of: ranker(rows, state.group, cols(), per) }; return ranks.of(r); };
  const counts = k => kind() === 'season' && isCount(cols().find(c => c[0] === k)), per = k => state.unit === 'per' && counts(k);
  const season = () => (state.years === 'all' ? '' : state.years);
  // A career: is this column an average of his seasons, from when to when he played, and his teams before the last one
  const mean = k => career() && isAverage(state.group, cols().find(c => c[0] === k), cols()), spell = r => (r.first === r.season ? r.season : `${r.first}-${r.season}`);
  const before = r => { const own = [...new Set(r.seasons.map(s => s.team))].filter(t => t !== r.team).map(t => teamOf(T, r.lg, t)?.name ?? 'another team'); return own.length ? ` · before: ${own.slice(0, 2).join(' and ')}${own.length > 2 ? ` and ${own.length - 2} more` : ''}` : ''; };
  // The two stats of the chart: how much he played across, what the table is sorted by up, until others are picked
  const axes = () => {
    const keys = cols().map(c => c[0]), s = start(), x = keys.includes(state.cx) ? state.cx : s.min[0];
    return [x, keys.includes(state.cy) ? state.cy : [state.sort, s.sort, ...keys].find(k => k !== x && keys.includes(k))];
  };
  const axis = k => { const [, , name, dec] = cols().find(c => c[0] === k), each = per(k) || (diff() && counts(k));
    return { name: `${name}${each ? ' per game' : ''}`, dec: each ? 1 : dec, low: lowGood(state.group, k), of: r => (diff() ? r.v[k] : statOf(r, k, per(k))) }; };
  const picked = () => T.meta.seasons.filter(s => LGS[state.lgs].includes(s.lg) && (state.years === 'all' || s.season === +state.years));
  // The weeks of the seasons chosen, the newest first, with their days once the games are there
  const weekOptions = () => {
    const weeks = [...new Set(picked().flatMap(s => s.weeks))].sort((a, b) => b - a), on = new Map();
    if (state.years !== 'all') for (const r of rows) if (r.day) { const d = on.get(r.w) ?? [r.day, r.day]; on.set(r.w, [r.day < d[0] ? r.day : d[0], r.day > d[1] ? r.day : d[1]]); }
    if (!weeks.includes(+state.week)) state.week = '';
    const said = w => { const d = on.get(w); return !d ? '' : `, ${days(...d)}`; };
    return h`${option('', 'Every week', state.week)}${weeks.map(w => option(w, `${weekLabel(state.lgs, w)}${said(w)}`, state.week))}`;
  };
  const yearOptions = () => {
    const ys = yearsFor();
    if (state.years !== 'all' && !ys.includes(+state.years)) state.years = String(ys[0]);
    return h`${ys.map(y => option(y, y, state.years))}${option('all', `All, ${ys.at(-1)}-${ys[0]}`, state.years)}`;
  };
  const drawFilters = () => {
    filters.innerHTML = String(h`${listField('slist')}<label><span class="label">Stats</span><select class="select" data-k="group">${Object.entries(T.meta.groups).filter(([, g]) => !single() || g.game.length).map(([k, g]) => option(k, g.label, state.group))}</select></label>
      <label><span class="label">Level</span><select class="select" data-k="lgs">${[['fbs', 'FBS'], ['fcs', 'FCS'], ['college', 'All college'], ['nfl', 'NFL']].map(([v, l]) => option(v, l, state.lgs))}</select></label>
      <label><span class="label" ${career() ? h`data-tip="careers"` : ''}>${career() ? 'Played in' : 'Season'}</span><select class="select" data-k="years">${yearOptions()}</select></label>
      ${single() ? h`<label><span class="label">Week</span><select class="select" data-k="week">${weekOptions()}</select></label>` : ''}
      <label><span class="label">Position</span><select class="select" data-k="spos">${option('', 'All', state.spos)}${POS_LIST.map(p => option(p, posLabel(p), state.spos))}</select></label>
      ${nthField('snth')}${teamField('sschool')}${confField(T, state.lgs, season(), 'sconf')}${past ? draftField('sdrafted') : ''}`);
  };
  const refresh = (key, html) => { filters.querySelector(`[data-k="${key}"]`).innerHTML = String(html); };
  const drawConds = () => {
    conds.innerHTML = String(h`${state.conds.map((c, i) => h`<div class="tk-cond"><select class="select" data-c="${i}" data-f="key" data-group="${state.group}" aria-label="Stat">${cols().map(k => option(k[0], k[2], c.key))}</select>
        <select class="select" data-c="${i}" data-f="op" aria-label="Compare">${option('min', 'at least', c.op)}${option('max', 'at most', c.op)}</select>
        <input class="input" type="number" step="any" data-c="${i}" data-f="value" value="${c.value}" aria-label="Value">
        ${diff() ? h`<select class="select" data-c="${i}" data-f="when" aria-label="Which season">${WHEN.map(([v, l]) => option(v, `${l}${v === 'change' && counts(c.key) ? ' per game' : ''}`, whenOf(c, cols())))}</select>` : counts(c.key) ? h`<select class="select" data-c="${i}" data-f="per" aria-label="In the season or per game">${option('', 'in the season', c.per ? '1' : '')}${option('1', 'per game', c.per ? '1' : '')}</select>` : ''}
        <button type="button" class="btn small ghost" data-drop="${i}" aria-label="Remove this filter">${icon('close')}</button></div>`)}
      <button type="button" class="btn small ghost" data-add>${icon('plus')}Add a stat filter</button>`);
  };
  const draw = () => {
    keep(); saved.draw();
    const there = whereTest(T.meta.teams, { school: state.sschool, conf: state.sconf }), want = past && state.sdrafted, only = board.on(state.slist), nth = nthTest(T.meta.seasons, state.snth);
    const week = single() && +state.week, best = GAME_START[state.group]?.sort;
    // The team, the conference and the experience are about a season. A career counts when one of its seasons, in the year picked, fits all of them
    const suits = s => (!there || there(s.lg, s.team, s.season)) && (!nth || nth(T.byId.get(s.id), s.lg, s.season)), fit = r => (career() ? r.seasons.some(s => (state.years === 'all' || s.season === +state.years) && suits(s)) : suits(r));
    const pool = there || want || only || week || nth || career() ? rows.filter(r => (!week || r.w === week) && (!only || only.has(r.id)) && (!(want || nth) || T.byId.has(r.id)) && fit(r) && (!want || fits(past.of(T.byId.get(r.id)), want))) : rows;
    const pass = diff() ? passing(pool, state.conds, state.spos, cols()) : applyFilters(pool, state.conds, state.spos);
    hits = sortRows(single() && best !== state.sort ? sortRows(pass, best) : pass, state.sort, state.dir, per(state.sort));      // three sacks each: the better grade first
    out.disabled = !hits.length;
    const chart = state.view === 'chart' && hits.length > 0;
    count.textContent = `${plural(hits.length, single() ? 'single game' : career() ? 'career' : 'player season')}${diff() ? ', each against the season before' : ''}.`;
    table.hidden = chart; figure.hidden = !chart; legend.hidden = !(colored() || career()) || !hits.length;
    if (career()) legend.textContent = `All ${{ fbs: 'FBS ', fcs: 'FCS ', nfl: 'NFL ' }[state.lgs] ?? 'college '}seasons in your files together, since ${yearsFor().at(-1)} (computed). Counts are added up, and rates such as yards per attempt follow from them. Grades and the other numbers with an average sign (ø) are the average of his seasons, each counted by how much he played.`;
    if (chart) { drawChart(); return; }
    const colors = colored();
    if (colors) legend.innerHTML = String(h`<span><i style="background:${tint(99)}"></i>better and <i style="background:${tint(1)}"></i>worse than the middle of his position, at his level in that season (computed).</span> The small number is the percentile: 90 is better than 90 of 100. Players with too few plays have none.`);
    table.innerHTML = String(hits.length ? h`<table><thead><tr><th class="l">Player</th>${single() ? h`<th class="l">Game</th>` : h`<th ${diff() ? h`data-tip="against last season"` : career() ? h`data-tip="careers"` : ''}>${diff() || career() ? 'Seasons' : 'Season'}</th><th>G</th>`}${shownCols().map(([k, s, n]) =>
      h`<th data-tip="${state.group}.${k}" data-tip-name="${n}${per(k) || (diff() && counts(k)) ? ' per game' : ''}" ${career() ? h`data-tip-more="${mean(k) ? 'Here: the average of his seasons, each counted by how much he played (computed).' : k === 'long' ? 'Here: the longest of all his seasons.' : isCount(cols().find(c => c[0] === k)) ? 'Here: all his seasons added up (computed).' : 'Here: worked out from the added-up numbers (computed).'}"` : ''} aria-sort="${k === state.sort ? (state.dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${k}">${mean(k) ? 'ø ' : ''}${s}${k === state.sort ? (state.dir < 0 ? ' ▼' : ' ▲') : ''}</button></th>`)}</tr></thead><tbody>
      ${hits.slice(0, shown).map((r, i) => {
        const p = T.byId.get(r.id), t = teamOf(T, r.lg, r.team), conf = r.lg === 'nfl' ? '' : confLabel(confOf(t, r.season)?.[1]), k = p && past?.of(p), no = board.at(r.id), rank = colors ? rankOf(r) : null;
        return h`<tr><td class="l"><div class="tk-pick"><a class="tk-who" href="#history/${r.id}"><i>${i + 1}</i>${mark(T, r.lg, r.team, 28)}<span><b>${p?.name ?? 'Unknown'}</b><small>${posLabel(r.pos)} · ${t?.name ?? ''}${conf ? ` · ${conf}` : ''}${diff() && r.was.team !== r.team ? ` · before: ${teamOf(T, r.was.lg, r.was.team)?.name ?? 'another team'}` : career() ? before(r) : ''}${k?.year ? h` · ${slot(k)}` : no ? h` · <span title="His place on the 2027 board">2027: No. ${no}</span>` : ''}</small></span></a>${career() ? cmpBtn(r.id, p?.name ?? 'Unknown', { s: r.lg === 'nfl' ? 'nfl' : 'college', small: true }) : cmpBtn(r.id, `${p?.name ?? 'Unknown'}, ${r.season}`, { s: `${r.lg}${r.season}`, small: true })}</div></td>
          ${single() ? h`<td class="l tk-game"><b>${result(r.us, r.them)}</b> ${r.opp ? `${r.home ? 'vs' : 'at'} ${teamOf(T, r.lg, r.opp)?.name ?? 'Unknown'}` : ''}<small>${r.day ? `${date(r.day)}, ${r.day.slice(0, 4)}` : `${r.season}, ${weekLabel(r.lg, r.w)}`}</small></td>` : diff() ? h`<td><a class="u" href="#compare/${r.id}.${r.lg}${r.season},${r.id}.${r.was.lg}${r.season - 1}" title="Both seasons side by side">${r.season - 1} to ${r.season}</a></td><td>${r.was.g} to ${r.g}</td>` : h`<td>${career() ? spell(r) : r.season}</td><td>${r.g}</td>`}${shownCols().map(c => { const [k, , , d] = c, on = k === state.sort;
            if (colors) {
              const v = statOf(r, k, per(k)), n = rank && !rank.few ? rank.of(c) : null;
              return h`<td class="tk-pc ${on ? 'on' : ''}" ${n ? h`style="background:${tint(n)}" title="${ordinal(n)} percentile of ${rank.n} ${LEVELS[r.lg]} players at ${posLabel(r.pos)} in ${r.season}"` : ''}>${v == null ? dash : num(v, per(k) ? 1 : d)}<small>${n ?? ''}</small></td>`;
            }
            return h`<td class="${on ? 'on' : ''}">${diff() ? changeCell(state.group, c, valueOf(r.was, c), valueOf(r.now, c), on) : cell(k, statOf(r, k, per(k)), per(k) ? 1 : d)}</td>`; })}</tr>`;
      })}</tbody></table>${hits.length > shown ? h`<button type="button" class="btn small ghost tk-more" data-more>Show more</button>` : ''}`
      : empty(single() ? { title: 'No game matches', text: 'Loosen a stat filter, or pick another week or season.', iconName: 'search' } : career() ? { title: 'No career matches', text: 'Loosen a stat filter, or look at every season.', iconName: 'search' } : { title: 'No player season matches', text: diff() && !rows.length ? 'Your files have no season before this one. Pick a later season.' : 'Loosen a stat filter or pick another season.', iconName: 'search' }));
  };
  const drawChart = () => {
    const [x, y] = axes(), on = state.cmark && board.on(state.cmark), stats = (key, label, now) => h`<label><span class="label">${label}</span><select class="select" data-ax="${key}">${cols().map(c => option(c[0], c[2], now))}</select></label>`;
    axesRow.innerHTML = String(h`${stats('cy', 'Up', y)}${stats('cx', 'Across', x)}<label><span class="label">Marked in blue</span><select class="select" data-ax="cmark">${[...LISTS.slice(1), ['', 'Nobody']].map(([v, l]) => option(v, l, state.cmark))}</select></label>`);
    drawScatter(plot, { rows: hits, x: axis(x), y: axis(y), change: diff(), mark: r => !!on && on.has(r.id), marked: on ? LISTS.find(([v]) => v === state.cmark)[1] : '',
      name: r => `${T.byId.get(r.id)?.name ?? 'Unknown'}${state.years === 'all' && !career() ? ` ’${String(r.season).slice(2)}` : ''}`,
      about: r => `${posLabel(r.pos)} · ${teamOf(T, r.lg, r.team)?.name ?? 'Unknown'} · ${single() ? `${r.opp ? `${r.home ? 'vs' : 'at'} ${teamOf(T, r.lg, r.opp)?.name ?? 'Unknown'}, ` : ''}${r.day ? `${date(r.day)}, ${r.day.slice(0, 4)}` : `${r.season}, ${weekLabel(r.lg, r.w)}`}` : diff() ? `${r.season - 1} to ${r.season}` : career() ? spell(r) : r.season}`,
      open: r => { location.hash = `#history/${r.id}`; } });
  };
  const load = async () => {
    const my = ++run;
    clearTimeout(timer);
    count.textContent = 'Loading…'; out.disabled = true;
    try {
      const got = await (single() ? singleGames : diff() ? againstLast : career() ? careers : leaders)(T, state.group, picked());
      if (my !== run || !alive()) return;
      rows = got; shown = PAGE;
      if (single()) refresh('week', weekOptions());
      draw();
    } catch (e) { if (my === run && alive()) count.textContent = `${e.message}. Open the tracker again to rebuild it.`; }
  };
  const about = () => {
    const name = k => cols().find(c => c[0] === k)[2];
    return facts([['Stats', T.meta.groups[state.group].label], ['Players', state.slist && LISTS.find(([v]) => v === state.slist)[1]], ['View', colored() && 'Percentiles'], ['Numbers', state.unit === 'per' ? 'Counting stats per game (computed), rates and grades as they are' : diff() ? 'Each season against the one before it (computed). Counting stats per game' : career() ? 'Whole careers at this level (computed): counts added up, grades and ratings as the average of his seasons, each counted by how much he played' : single() && 'Single games'], ['Level', filters.querySelector('[data-k="lgs"]').selectedOptions[0].textContent], [career() ? 'Played in' : 'Season', filters.querySelector('[data-k="years"]').selectedOptions[0].textContent], ['Week', single() && state.week && filters.querySelector('[data-k="week"]').selectedOptions[0].textContent],
      ['Position', posLabel(state.spos)], ['Experience', nthSaid(state.snth)], ['Team', state.sschool], ['Conference', confLabel(state.sconf)], ['Drafted', state.sdrafted && DRAFTED.find(([v]) => v === state.sdrafted)[1]], ['Stat filters', state.conds.filter(c => c.value !== '').map(c => `${name(c.key)}${c.per && !diff() ? ' per game' : ''} ${c.op === 'max' ? 'at most' : 'at least'} ${c.value}${diff() ? ` ${WHEN.find(([v]) => v === whenOf(c, cols()))[1]}` : ''}`).join('; ')],
      ['Sorted by', `${diff() ? 'The change in ' : ''}${name(state.sort)}${per(state.sort) || (diff() && counts(state.sort)) ? ' per game' : ''}, ${state.dir > 0 ? 'lowest' : 'highest'} first`]]);
  };
  offs.push(on(top, 'click', '[data-savesearch]', () => saved.ask(about())), on(filters, 'input', '[data-k]', (e, x) => {
    const k = x.dataset.k;
    state[k] = x.value;
    if (k === 'group') { Object.assign(state, { other: null, cx: '', cy: '' }); reset(); drawConds(); }
    if (k === 'lgs') refresh('years', yearOptions());
    if (k === 'lgs' || k === 'years') refresh('sconf', confOptions(T, state.lgs, season(), 'sconf'));
    if (['group', 'lgs', 'years'].includes(k)) load(); else { shown = PAGE; clearTimeout(timer); timer = setTimeout(draw, 90); }
  }), on(top, 'click', '[data-export]', () => save(fileName(T.meta.groups[state.group].label, state.slist && LISTS.find(([v]) => v === state.slist)[1], state.unit === 'per' ? 'per game' : diff() ? 'against the season before' : career() ? 'careers' : single() && 'single games', state.lgs, state.years === 'all' ? 'all seasons' : state.years, single() && state.week && `week ${state.week}`, nthSaid(state.snth), posLabel(state.spos), state.sschool, confLabel(state.sconf)),
    (single() ? gamesFile : diff() ? changesFile : career() ? careersFile : statsFile)(T, state.group, hits, about(), { at: board.at, per: state.unit === 'per', ...(colored() ? { rank: rankOf } : {}) }), plural(hits.length, single() ? 'single game' : career() ? 'career' : 'player season'))), on(conds, 'input', '[data-c]', (e, x) => {
    const c = state.conds[+x.dataset.c], f = x.dataset.f;
    c[f] = f === 'per' ? !!x.value : x.value;
    if (f === 'key') { if (!counts(c.key)) c.per = false; drawConds(); conds.querySelector(`[data-c="${x.dataset.c}"][data-f="key"]`).focus(); }      // only a counting stat has "per game"
    shown = PAGE; clearTimeout(timer); timer = setTimeout(draw, 150);
  }), on(conds, 'click', '[data-drop]', (e, b) => { state.conds.splice(+b.dataset.drop, 1); drawConds(); draw(); }),
  on(conds, 'click', '[data-add]', () => { state.conds.push({ key: state.sort, op: 'min', value: '', per: per(state.sort) }); drawConds(); }),
  on(table, 'click', '[data-sort]', (e, b) => {
    const k = b.dataset.sort;
    state.dir = k === state.sort ? -state.dir : lowGood(state.group, k) ? 1 : -1;
    state.sort = k; draw();
  }), on(table, 'click', '[data-more]', () => { const from = shown; shown += PAGE; draw(); firstNew(el, from); }), on(axesRow, 'change', '[data-ax]', (e, x) => {
    const k = x.dataset.ax, [cx, cy] = axes();
    if (k === 'cx' && x.value === cy) state.cy = cx; else if (k === 'cy' && x.value === cx) state.cx = cy;      // the same stat twice: they change places
    state[k] = x.value; draw();
    axesRow.querySelector(`[data-ax="${k}"]`).focus();
  }));
  let wide = 0;
  const sees = new ResizeObserver(() => { if (!figure.hidden && plot.clientWidth && Math.abs(plot.clientWidth - wide) > 2) { const first = !wide; wide = plot.clientWidth; if (!first) drawChart(); } });
  sees.observe(plot);
  drawFilters(); drawConds(); load();
  return () => { run++; clearTimeout(timer); sees.disconnect(); offs.forEach(f => f()); };
}

// ---------- latest games ----------
const ENOUGH = 20;       // snaps before a game's grade says much
const SORTS = [['grade', 'Best grade'], ['up', 'Above his season'], ['down', 'Below his season'], ['board', '2027 board'], ['snaps', 'Snaps']];
function games(el, T, alive, past, board) {
  const pick = (key, label, opts, tip = '') => h`<label><span class="label" ${tip ? h`data-tip="${tip}"` : ''}>${label}</span><select class="select" data-k="${key}">${opts.map(([v, l]) => option(v, l, state[key]))}</select></label>`;
  el.innerHTML = String(h`<div class="surface tk-filters">${pick('llist', 'Show', LISTS)}${pick('llgs', 'Level', [['college', 'College'], ['fbs', 'FBS'], ['fcs', 'FCS'], ['nfl', 'NFL']])}
      <label><span class="label">Games</span><select class="select" data-k="lweek"></select></label>
      ${pick('lpos', 'Position', [['', 'All'], ...POS_LIST.map(p => [p, posLabel(p)])])}${pick('lsort', 'Order', SORTS)}</div>${bar()}<div class="tk-list"></div>
      <p class="note">${src('published', 'Grades and stats: PFF, from your files')} ${src('computed', `Against his season: this game's grade minus his season grade. Ordered by grade, players with fewer than ${ENOUGH} snaps come last`)}</p>`);
  const [, top, list] = el.children, count = top.firstElementChild, out = top.lastElementChild, when = el.querySelector('[data-k="lweek"]');
  let got = null, hits = [], shown = PAGE, run = 0, asked = !!state.lweek, skipped = null;      // asked: you chose the games yourself. skipped: the newest games, when nobody on the list played in them
  const diff = r => (r.grade == null || r.usual == null ? null : Math.round((r.grade - r.usual) * 10) / 10), enough = r => r.snaps == null || r.snaps >= ENOUGH;
  const by = { grade: r => r.grade, up: diff, down: r => (diff(r) == null ? null : -diff(r)), board: r => (board.at(r.id) ? -board.at(r.id) : null), snaps: r => r.snaps };
  const said = w => (w.week ? weekLabel(state.llgs, w.week) : days(w.from, w.to)), before = (x = got) => x.weeks.find(w => (w.week ? w.week < x.week.week : w.from < x.week.from));
  const listed = rows => { const only = board.on(state.llist); return rows.filter(r => (!only || only.has(r.id)) && plays(r.pos, state.lpos) && T.byId.has(r.id)); };
  const draw = () => {
    keep();
    if (!got) return;
    const only = board.on(state.llist), val = by[state.lsort];
    hits = listed(got.rows)
      .sort((a, b) => (['board', 'snaps'].includes(state.lsort) ? 0 : enough(b) - enough(a)) || (val(b) ?? -1e4) - (val(a) ?? -1e4) || (b.grade ?? -1) - (a.grade ?? -1));
    out.disabled = !hits.length;
    const who = state.llist === 'class' ? ' of the 2027 class' : state.llist === 'mine' ? ' on My Board' : state.llist === 'follow' ? ' you follow' : '';
    count.textContent = got.week ? `${plural(hits.length, 'player')}${who} played. Games: ${said(got.week)}.${skipped ? ` Nobody on this list played in the newest ones, ${said(skipped)}.` : ''}` : 'No games by week in your PFF files.';
    list.innerHTML = String(hits.length ? h`${hits.slice(0, shown).map((r, i) => {
      const p = T.byId.get(r.id), no = board.at(r.id), d = diff(r);
      return h`<div class="tk-row tk-played"><a href="#history/${r.id}">${mark(T, r.lg, r.team, 38)}<span class="tk-name"><b>${p.name}</b><small>${posLabel(r.pos)} · ${teamOf(T, r.lg, r.team)?.name ?? ''}${no ? ` · 2027: No. ${no}` : ''}</small></span>
        <span class="tk-last"><small>${r.opp ? h`<b>${result(r.us, r.them)}</b> ${r.home ? 'vs' : 'at'} ${teamOf(T, r.lg, r.opp)?.name ?? 'unknown'}, ` : ''}${r.day ? date(r.day) : ''}${r.snaps == null ? '' : ` · ${plural(r.snaps, 'snap')}`}</small>
          ${didLine(T, r.group, r.pos, k => r.v[k], r.group === r.side ? 'grade' : '')}</span>
        <span class="tk-c" data-tip="${r.side ?? 'off'}.grade"><small>Game grade</small><b class="tk-big">${cell('grade', r.grade, 1)}</b></span>
        <span class="tk-c" data-tip="game against season"><small>Season ${r.usual == null ? '' : r.usual.toFixed(1)}</small>${d == null ? h`<span class="nil">${dash}</span>` : h`<span class="${d >= 5 ? 'g-hi' : d <= -5 ? 'g-lo' : ''}">${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toFixed(1)}</span>`}</span></a>
        <span class="tk-acts">${followBtn(r.id, p.name)}</span></div>`;
    })}${hits.length > shown ? h`<button type="button" class="btn small ghost tk-more" data-more>Show more</button>` : ''}`
      : empty(['mine', 'follow'].includes(state.llist) && !only.size ? { title: state.llist === 'mine' ? 'My Board is empty' : 'You follow no one yet', text: state.llist === 'mine' ? 'Press the star on any player of the 2027 class.' : 'Press Follow on any player.', iconName: 'star' }
        : { title: 'Nobody played', text: state.llgs === 'nfl' && state.llist === 'class' ? 'The 2027 class plays in college.' : 'Pick other games, or show everybody.', iconName: 'search',
          action: String(state.llgs === 'nfl' && state.llist ? h`<button type="button" class="btn small" data-all>Show everybody</button>` : before() ? h`<button type="button" class="btn small" data-before>Show ${said(before())}</button>` : '') }));
  };
  const load = async () => {
    const my = ++run;
    count.textContent = 'Loading…'; out.disabled = true;
    try {
      const newest = await latest(T, LGS[state.llgs], state.lweek);
      let x = newest;
      // Without a choice of yours it opens on the newest games with somebody to show: a late bowl can have nobody of the 2027 class
      for (let i = 0; i < 5 && !asked && x.week && before(x) && !listed(x.rows).length && board.on(state.llist)?.size !== 0; i++) x = await latest(T, LGS[state.llgs], before(x).id);
      if (!listed(x.rows).length) x = newest;
      if (my !== run || !alive()) return;
      got = x; shown = PAGE; skipped = x === newest ? null : newest.week;
      if (!skipped) state.lweek = x.week && x.week !== x.weeks[0] ? x.week.id : '';      // the next visit looks at the newest games again
      when.innerHTML = String(h`${x.weeks.map((w, i) => option(i ? w.id : '', w.id === 'last' ? 'Last 7 days' : `${said(w)}${i ? '' : ' (newest)'}`, skipped ? x.week.id : state.lweek))}`);
      draw();
    } catch (e) { if (my === run && alive()) count.textContent = `${e.message}. Open the tracker again to rebuild it.`; }
  };
  const label = (opts, v) => opts.find(([x]) => x === v)[1];
  const about = () => facts([['Players', label(LISTS, state.llist)], ['Games', got.week && `${said(got.week)}${got.week.to ? `, ${got.week.to.slice(0, 4)}` : ''}`], ['Position', posLabel(state.lpos)], ['Order', label(SORTS, state.lsort)]]);
  const offs = [on(el, 'input', '[data-k]', (e, x) => { state[x.dataset.k] = x.value; if (x.dataset.k === 'llgs') { state.lweek = ''; asked = false; } if (x.dataset.k === 'lweek') asked = true; if (['llgs', 'lweek'].includes(x.dataset.k) || (x.dataset.k === 'llist' && !asked)) load(); else { shown = PAGE; draw(); } }),
    on(el, 'click', '[data-more]', () => { const from = shown; shown += PAGE; draw(); firstNew(el, from); }), on(el, 'click', '[data-before]', () => { state.lweek = before().id; asked = true; load(); }), on(el, 'click', '[data-all]', () => { state.llist = el.querySelector('[data-k="llist"]').value = ''; load(); }), wireFollow(el, T),
    on(el, 'click', '[data-export]', () => save(fileName('games', got.week.id === 'last' ? got.week.to : got.week.id, state.llist && label(LISTS, state.llist), posLabel(state.lpos)), latestFile(T, hits, about(), { at: board.at, diff }), plural(hits.length, 'player')))];
  load();
  return () => { run++; offs.forEach(f => f()); };
}

// ---------- past drafts ----------
// [key, heading, tip, value of a pick (what it sorts by), how it shows, where the first click starts]
const DCOLS = [
  ['no', 'Pick', 'draft slot', k => k.year * 1000 + (k.no || 32 * k.round), k => h`${k.no || dash}<small>Round ${k.round}</small>`, 1],
  ['college', 'College grade', 'past.college', k => k.grade, k => cell('grade', k.grade, 1), -1],
  ['games', 'G', 'past.games', k => k.games, k => k.games, -1], ['starts', 'Starter', 'past.starts', k => k.starts, k => k.starts, -1],
  ['bowls', 'Pro Bowls', 'past.bowls', k => k.bowls, k => k.bowls, -1], ['allpro', 'All-Pro', 'past.allpro', k => k.allpro, k => k.allpro, -1],
  ['value', 'Career value', 'past.value', k => k.value, k => k.value, -1], ['latest', 'Latest NFL grade', 'past.latest', k => k.now, k => cell('grade', k.now, 1), -1],
  ['last', 'Last season', 'past.last', k => k.last, k => k.last, -1],
];
// The same table for the combine: everybody who was there, drafted or not
const short = { height: 'Height', weight: 'Weight', forty: '40', vertical: 'Vertical', broad_jump: 'Broad', bench: 'Bench', cone: '3-cone', shuttle: 'Shuttle' };
const CCOLS = [['no', 'Pick', 'draft slot', k => (k.round ? k.year * 1000 + k.no : null), k => (k.round ? h`${k.no}<small>Round ${k.round}</small>` : k.round === 0 ? h`<span class="tk-un">Undrafted</span>` : null), 1],
  ['score', 'Athletic score', 'combine.score', k => k.score, k => (k.score == null ? null : h`<b>${num(k.score, 1)}</b>`), -1],
  ...TESTS.map(([t]) => [t, short[t], `combine.${t}`, k => k.v[t], k => (k.v[t] == null ? null : h`${show(t, k.v[t])}${k.pct[t] == null ? '' : h`<small>${ordinal(k.pct[t])}</small>`}`), LOW.has(t) ? 1 : -1])];
function drafts(el, T, alive, past) {
  if (!past) { el.innerHTML = String(h`<div class="surface">${empty({ title: 'The past drafts could not be read', text: 'Open the app again. If this stays, install it again.' })}</div>`); return null; }
  const real = past.picks.filter(k => k.year >= past.first), years = [...new Set(real.map(k => k.year))].sort((a, b) => b - a), groups = [...new Set(real.map(k => k.pos))];
  const teams = [...new Set(real.map(k => k.team))].sort((a, b) => teamArt(a).name.localeCompare(teamArt(b).name)), pick = (key, label, opts) => h`<label><span class="label">${label}</span><select class="select" data-k="${key}">${opts.map(([v, l]) => option(v, l, state[key]))}</select></label>`;
  const ran = () => state.dview === 'combine', cols = () => (ran() ? CCOLS : DCOLS);
  let combine = null, rows = [], hits = [], shown = PAGE, run = 0, timer = null;
  el.innerHTML = String(h`<div class="surface tk-filters"></div>${bar(h`<div data-view></div>`)}<div class="tbl tk-table tk-drafts"></div><p class="note"></p>`);
  const [filters, top, table, foot] = el.children, count = top.firstElementChild, out = top.lastElementChild;
  const drawFilters = () => {
    const ys = ran() && combine ? combine.years.filter(y => y >= past.first) : years, rounds = ran() ? DRAFTED : [['', 'All'], ...[1, 2, 3, 4, 5, 6, 7].map(r => [String(r), `Round ${r}`])];
    if (state.dyear !== 'all' && !ys.includes(+state.dyear)) state.dyear = String(ys[0]);
    if (!rounds.some(([v]) => v === state.dround)) state.dround = '';
    if (!cols().some(c => c[0] === state.dsort)) Object.assign(state, { dsort: 'no', ddir: 1 });
    filters.innerHTML = String(h`${pick('dyear', ran() ? 'Combine' : 'Draft', [...ys.map(y => [y, y]), ['all', `Every ${ran() ? 'year' : 'draft'} (${ys.at(-1)}-${ys[0]})`]])}
      ${pick('dround', ran() ? 'Drafted' : 'Round', rounds)}
      ${pick('dpos', 'Position', [['', 'All'], ...POS_LIST.filter(p => groups.some(g => plays(g, p))).map(p => [p, posLabel(p)])])}
      ${pick('dteam', 'Drafted by', [['', 'All teams'], ...teams.map(t => [t, teamArt(t).name])])}
      <label><span class="label">College</span><input class="input" type="search" data-k="dcollege" value="${state.dcollege}" placeholder="Any college" autocomplete="off" spellcheck="false"></label>`);
    foot.innerHTML = String(ran() ? h`${src('published', `Results and picks: Pro Football Reference, through ${dateLong(combine?.read ?? past.read)}`)} ${src('computed', 'The small numbers are percentiles at his position since 2000')} 2021 had no combine, so those are the players' own pro days.`
      : h`${src('published', `Picks, games and honors: Pro Football Reference, through ${dateLong(past.read)}`)} ${src('published', 'Grades: PFF, from your files, which hold college seasons since 2014')}`);
  };
  const draw = () => {
    keep();
    const val = cols().find(c => c[0] === state.dsort)[3], q = norm(state.dcollege), whole = rows.some(k => norm(k.college) === q), slot = k => (k.round ? k : k.round === 0 ? 'none' : null);      // "Texas" is not Texas Tech
    hits = rows.filter(k => fits(slot(k), state.dround) && plays(k.pos, state.dpos) && (!state.dteam || k.team === state.dteam)
      && (!q || (whole ? norm(k.college) === q : norm(k.college).includes(q))))
      .sort((a, b) => { const x = val(a), y = val(b); return (x == null) - (y == null) || (x - y) * state.ddir || b.year - a.year || (a.no || 999) - (b.no || 999); });
    out.disabled = !hits.length;
    count.textContent = `${plural(hits.length, ran() ? 'player' : 'pick')}. Click a column to sort by it.`;
    table.innerHTML = String(hits.length ? h`<table><thead><tr><th class="l">Player</th>${state.dyear === 'all' ? h`<th data-tip="draft slot">${ran() ? 'Year' : 'Draft'}</th>` : ''}${cols().map(([k, label, tip]) => h`<th data-tip="${tip}" data-tip-name="${label}" aria-sort="${k === state.dsort ? (state.ddir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${k}">${label}${k === state.dsort ? (state.ddir < 0 ? ' ▼' : ' ▲') : ''}</button></th>`)}</tr></thead><tbody>
      ${hits.slice(0, shown).map(k => {
        const who = h`${k.team ? logo(k.team, 28) : schoolLogo(k.college, 28)}<span><b>${k.name}</b><small>${posLabel(k.pos)} · ${k.college}${k.team ? ` · ${teamArt(k.team).nick}` : ''}</small></span>`;
        return h`<tr><td class="l"><div class="tk-pick">${k.id ? h`<a class="tk-who" href="#history/${k.id}">${who}</a>${cmpBtn(k.id, k.name, { small: true })}` : h`<span class="tk-who">${who}</span>`}</div></td>${state.dyear === 'all' ? h`<td>${k.year}</td>` : ''}
          ${cols().map(([key, , , , show]) => { const v = show(k); return h`<td class="${key === state.dsort ? 'on' : ''}">${v ?? h`<span class="nil">${dash}</span>`}</td>`; })}</tr>`;
      })}</tbody></table>${hits.length > shown ? h`<button type="button" class="btn small ghost tk-more" data-more>Show more</button>` : ''}`
      : empty({ title: `No ${ran() ? 'player' : 'pick'} matches`, text: 'Clear a filter or choose another year.', iconName: 'search' }));
  };
  const load = async () => {
    const my = ++run;
    count.textContent = 'Loading…'; out.disabled = true;
    let grades = new Map();
    if (ran() && !combine) {
      const C = await loadCombine();
      if (my !== run || !alive()) return;
      if (!C) { count.textContent = ''; table.innerHTML = String(empty({ title: 'The combine results could not be read', text: 'Open the app again. If this stays, install it again.' })); return; }
      combine = C;
    }
    drawFilters();
    const inYear = k => state.dyear === 'all' || k.year === +state.dyear, list = ran() ? combine.rows.filter(k => k.year >= past.first && inYear(k)) : real.filter(inYear);
    if (!ran()) try { grades = await collegeGrades(T, list); } catch (e) { console.error(e); }
    if (my !== run || !alive()) return;
    rows = ran() ? list : list.map(k => ({ ...k, club: teamArt(k.team).name, grade: grades.get(k.id) ?? null, now: T.byId.get(k.id)?.pro.length ? T.byId.get(k.id).grade : null }));
    shown = PAGE;
    draw();
  };
  const about = () => facts([[ran() ? 'Combine' : 'Draft', state.dyear === 'all' ? `${(ran() ? combine.years.filter(y => y >= past.first) : years).at(-1)}-${years[0]}` : state.dyear], ['Drafted', state.dround && DRAFTED.find(([v]) => v === state.dround)[1]], ['Position', posLabel(state.dpos)], ['Drafted by', state.dteam && teamArt(state.dteam).name], ['College', state.dcollege],
    [ran() ? 'Results' : 'Picks and careers', `Pro Football Reference, by way of nflverse, read ${dateLong(ran() ? combine.read : past.read)}`]]);
  top.querySelector('[data-view]').append(seg([{ value: 'career', label: 'Careers' }, { value: 'combine', label: 'Combine' }], ran() ? 'combine' : 'career', v => { state.dview = v === 'combine' ? v : ''; Object.assign(state, { dsort: 'no', ddir: 1 }); load(); }, 'What the table shows'));
  const offs = [on(el, 'input', '[data-k]', (e, x) => { state[x.dataset.k] = x.value; if (x.dataset.k === 'dyear') load(); else { shown = PAGE; clearTimeout(timer); timer = setTimeout(draw, 90); } }),
    on(top, 'click', '[data-export]', () => save(fileName(ran() ? 'combine' : 'drafts', state.dyear, state.dround && DRAFTED.find(([v]) => v === state.dround)[1], posLabel(state.dpos), state.dteam && teamArt(state.dteam).nick, state.dcollege),
      ran() ? combineFile(T, hits.map(k => ({ ...k, club: k.team ? teamArt(k.team).name : null })), about()) : draftsFile(T, hits, about()), plural(hits.length, ran() ? 'player' : 'pick'))),
    on(table, 'click', '[data-sort]', (e, b) => { const k = b.dataset.sort; state.ddir = k === state.dsort ? -state.ddir : cols().find(c => c[0] === k)[5]; state.dsort = k; draw(); }),
    on(table, 'click', '[data-more]', () => { const from = shown; shown += PAGE; draw(); firstNew(el, from); })];
  drawFilters();
  load();
  return () => { run++; clearTimeout(timer); offs.forEach(f => f()); };
}

// ---------- following ----------
function following(el, T, alive, past) {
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
      return h`<div class="tk-row"><a href="#history/${p.id}">${mark(T, w.lg, w.f, 38)}<span class="tk-name"><b>${p.name}</b><small>${head(p)}</small>${noteLine(p.id)}</span>
        <span class="tk-last">${g ? lastGame(T, p, s, g) : 'No games in his last two seasons'}</span></a><span class="tk-acts">${cmpBtn(p.id, p.name)}${followBtn(p.id, p.name)}</span></div>`;
    })}</div>`);
    el.querySelector('.tk-count').textContent = `You follow ${plural(list.length, 'player')}. The newest game of each is shown.`;
  };
  draw();
  const offs = [wireFollow(el, T, draw), on(el, 'click', '[data-export]', () => save(fileName('following'), playersFile(T, list, [], drafted(past), null, list.some(p => store.noteOn(p.id)) ? store.noteOn : null), plural(list.length, 'player')))];
  return () => offs.forEach(f => f());
}

function lastGame(T, p, s, g) {
  const [w, , opp, home, day, us, them, st] = g;
  const grp = st[mainGroup(p.pos)] ? mainGroup(p.pos) : Object.keys(st).find(k => k !== 'off') ?? Object.keys(st)[0], { game } = T.meta.groups[grp];
  return h`<small>${s.season} season, ${day ? date(day) : weekLabel(s.lg, w)} · ${home ? 'vs' : 'at'} ${teamOf(T, s.lg, opp)?.name ?? 'unknown'} · ${result(us, them)}</small>
    ${didLine(T, grp, p.pos, k => st[grp][game.indexOf(k)])}`;
}
