// The shell: loads the data, then routes between screens.
//
// Routes (hash): #home (default; #players when this computer has tracker data), #players, #history/PFF_ID, #compare/PFF_ID,PFF_ID, #watch, #mock, #board, #mine, #teams, #team/ABBR, #trade/ABBR,ABBR, #player/ID, #sims, #about, #news, #kit (dev).
// View contract: each module in js/views exports view(el, D, arg). It renders into el (a fresh
// <section class="v-NAME">) and may return a cleanup function (or a promise of one). The router calls the
// previous screen's cleanup before rendering the next one.
// A player page opens as a full-screen sheet OVER the current screen, which keeps running underneath.
// Loading #player/ID directly shows it over Home. Esc or the close button closes it: history goes back if
// the sheet was opened by navigation, else the address is set back to the screen underneath.

import './ui/compat.js';
import { isApp, isMac, tracker, loadData, checkForUpdate } from './platform.js';
import { $, $$, h, toast, sheet, bottomSheet, closeAll, icon } from './ui/dom.js';
import { initArt } from './ui/art.js';
import { initFaces } from './ui/face.js';
import { install } from './ui/parts.js';
import { initSearch } from './ui/search.js';
import { initTips } from './ui/tip.js';
import { date, dateLong } from './ui/fmt.js';
import { fetchGames } from './standings.js';
import { refreshStandings, followStandings, standingsLine } from './live.js';
import { loadTracker, pffClass } from './tracker.js';
import { useStats, fromPffModel } from './stats.js';
import { store } from './store.js';
import { initTracker } from './ui/tracker-parts.js';
import { refreshCompareBar } from './ui/compare-bar.js';
import { startPff } from './ui/pff-update.js';
import { restoreSims } from './ui/sims-run.js';
import { useCached, refreshCollege } from './college-games.js';
import { initCalls } from './ui/calls.js';

const FILES = ['prospects', 'teams', 'value_chart', 'hit_rates', 'combine_pct', 'meta', 'model_report', 'ai_model',
  'trade_market', 'art', 'college_games', 'board_moves', 'class_depth', 'mocks'];
const OPTIONAL = ['art', 'college_games', 'board_moves', 'class_depth', 'mocks'];
const DRAFT_YEAR = 2027; // the season fetched live is the one before; data/teams.json's draft_year says the same

if (isApp) document.documentElement.classList.add('app');
if (isApp && isMac) document.documentElement.classList.add('app-mac');
const NAME = tracker ? 'Player Tracker' : 'Mock Draft 2027';
// The page's top bar is the title bar of the Player Tracker window: drag it, or double-click it.
if (tracker) document.addEventListener('mousedown', e => { if (!e.button && e.target.hasAttribute?.('data-tauri-drag-region')) tracker.call(e.detail === 2 ? 'zoom' : 'drag'); });

const ROUTES = {
  home: { mod: 'home', title: 'Home', tab: 'home' },
  players: { mod: 'players', title: 'Players', tab: 'players' },
  history: { mod: 'history', title: 'Player history', tab: 'players' },
  compare: { mod: 'compare', title: 'Side by side', tab: 'players' },
  roster: { mod: 'roster', title: 'Team season', tab: 'players' },
  mock: { mod: 'draft', title: 'Mock Draft', tab: 'mock', foot: false },
  board: { mod: 'board', title: 'Big Board', tab: 'board' },
  mine: { mod: 'mine', title: 'My Board', tab: 'mine' },
  teams: { mod: 'teams', title: 'Teams', tab: 'teams' },
  team: { mod: 'teams', title: 'Teams', tab: 'teams' },
  watch: { mod: 'watch', title: 'Games to watch', tab: 'home' },
  standings: { mod: 'standings', title: 'Standings', tab: 'teams' },
  trade: { mod: 'trade', title: 'Trade calculator', tab: 'teams' },
  sims: { mod: 'sims', title: 'Simulations', tab: 'sims', more: true },
  about: { mod: 'about', title: 'Model and data', tab: 'about', more: true },
  news: { mod: 'news', title: 'What\'s new', tab: 'news', more: true },
  kit: { mod: 'kit', title: 'Component kit', tab: '' },
};

let D = null;
let base = null;       // the screen under any sheet: {name, arg, key, section, cleanup}
let player = null;     // the open player sheet: {handle, cleanup, id}
let seq = 0, pseq = 0, routed = false, depth = 0;
const mods = {};
const loadMod = m => (mods[m] ??= import(`./views/${m}.js`).catch(e => { delete mods[m]; throw e; }));
const safe = fn => { try { fn?.(); } catch (e) { console.error(e); } };

function parse(hash = location.hash) {
  let s = hash.replace(/^#\/?/, '');
  try { s = decodeURIComponent(s); } catch (e) { /* keep as typed */ }
  const [name, ...rest] = s.split('/');
  const arg = rest.join('/') || undefined;
  if (name === 'player' && arg) return { name, arg, key: `player/${arg}` };
  if (!ROUTES[name] || (['team', 'history', 'roster'].includes(name) && !arg)) return { name: 'home', key: 'home' };
  return { name, arg, key: arg ? `${name}/${arg}` : name };
}

function showError(section, e) {
  console.error(e);
  section.innerHTML = String(h`<div class="oops surface"><h1>This screen could not load.</h1><p class="muted">Something went wrong while drawing it. The rest of the app still works.</p><p><code>${e?.message ?? e}</code></p><p><a class="btn small" href="#home">Go to Home</a></p></div>`);
}

function runView(mod, section, arg, owner) {
  try {
    const ret = mod.view(section, D, arg);
    if (typeof ret === 'function') owner.cleanup = ret;
    else if (ret && typeof ret.then === 'function') {
      ret.then(fn => {
        if (typeof fn !== 'function') return;
        if (owner.section === section) owner.cleanup = fn; else safe(fn);
      }).catch(e => showError(section, e));
    }
  } catch (e) { showError(section, e); }
}

// ---------- chrome state ----------
function setChrome(r) {
  const cfg = ROUTES[r?.name] ?? ROUTES.home;
  for (const a of $$('[data-tab]')) {
    const on = a.dataset.tab === cfg.tab || (a.dataset.tab === 'more' && cfg.more && window.matchMedia('(max-width:760px)').matches);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const foot = $('#foot');
  const showFoot = cfg.foot !== false && D;
  foot.hidden = !showFoot;
  document.body.classList.toggle('nofoot', !showFoot);
  document.body.dataset.route = r?.name ?? 'home';
  const t = r?.name === 'team' && D?.teams?.teams?.[r.arg] ? D.teams.teams[r.arg].name : cfg.title;
  document.title = r?.name === 'home' ? NAME : `${t} · ${NAME}`;
  refreshCompareBar();
}

async function renderBase(r, { first = false } = {}) {
  const my = ++seq;
  const cfg = ROUTES[r.name];
  let mod;
  try { mod = await loadMod(cfg.mod); } catch (e) { mod = { view: el => showError(el, e) }; }
  if (my !== seq) return;
  if (base) safe(base.cleanup);
  closeAll('route');
  const view = $('#view');
  const section = document.createElement('section');
  section.className = `v-${cfg.mod}`;
  section.dataset.route = r.name;
  view.replaceChildren(section);
  base = { ...r, section, cleanup: null };
  setChrome(r);
  window.scrollTo(0, 0);
  runView(mod, section, r.arg, base);
  onScroll();
  if (!first) view.focus({ preventScroll: true });
}

async function openPlayer(id) {
  const my = ++pseq;
  let mod;
  try { mod = await loadMod('player'); } catch (e) { mod = { view: el => showError(el, e) }; }
  if (my !== pseq) return;
  const p = D.byId.get(+id);
  const label = p ? p.name : 'Player';
  const section = document.createElement('section');
  section.className = 'v-player';
  if (player) {
    safe(player.cleanup);
    player.cleanup = null;
    player.handle.set(section, label);
  } else {
    const ref = { cleanup: null };
    ref.handle = sheet({ content: section, label, cls: 'player-sheet', onClose: reason => sheetClosed(ref, reason) });
    player = ref;
  }
  player.id = id;
  player.section = section;
  document.title = `${label} · ${NAME}`;
  runView(mod, section, id, player);
}

function sheetClosed(ref, reason) {
  safe(ref.cleanup);
  if (player === ref) player = null;
  if (base) setChrome(base);
  if (reason === 'route') return; // the address already moved on
  if (depth > 0) history.go(-depth);
  else history.replaceState(null, '', `#${base?.key ?? 'home'}`);
  depth = 0;
}

async function route() {
  const r = parse();
  if (r.name === 'player') {
    // depth = how many player pages sit on top of the screen underneath (0 = opened by a direct link)
    let d = history.state?.md;
    if (d == null) {
      d = !routed ? 0 : player ? depth + 1 : 1;
      history.replaceState({ ...(history.state ?? {}), md: d }, '');
    }
    depth = d;
    routed = true;
    if (!base) await renderBase(parse('#home'), { first: true });
    openPlayer(r.arg);
    return;
  }
  const first = !routed;
  routed = true;
  if (player) player.handle.close('route');
  depth = 0;
  if (base && base.key === r.key) { setChrome(base); return; }
  renderBase(r, { first });
}

// ---------- top bar ----------
const top = $('#top');
function onScroll() { top.classList.toggle('solid', window.scrollY > 8); }

// ---------- data pill, footer, More ----------
function dataStatus() {
  const built = D.meta.built, pff = D.class_built;
  if (pff) return { short: `PFF data: ${date(pff)}`, long: `College stats${fromPffModel() ? ', the draft model and the class' : ''} built from your PFF files on ${dateLong(pff)}. Public boards and team data built ${dateLong(built)}.` };
  return { short: `Draft data: ${date(built)}`, long: `Data built ${dateLong(built)} at ${String(built).slice(11, 16) || '–'}.` };
}

function setPill(ready, busy, problem) {
  const pill = $('#datapill');
  const st = dataStatus();
  pill.hidden = false;
  pill.classList.toggle('ready', !!ready);
  pill.classList.toggle('busy', !!busy);
  pill.classList.toggle('bad', !!problem);
  pill.href = problem ? '#players' : '#about';
  pill.querySelector('span').textContent = ready ? 'New data ready, reload' : busy || (problem ? 'No PFF files' : st.short);
  pill.title = ready ? 'Newer data is on this computer. Reload to use it.' : problem || `${st.long} Open Model and data.`;
  pill.setAttribute('aria-label', ready ? 'New data ready. Reload to use it.' : problem || `${st.short}. Open Model and data.`);
  pill.onclick = ready ? e => { e.preventDefault(); location.reload(); } : null;
}

function renderFoot() {
  const boards = (D.meta.boards ?? []).map(b => `${b.label} (${b.date})`).join(', ');
  $('#foot').innerHTML = String(h`
    <div class="foot-row"><a class="brand wide" href="${tracker ? '#players' : '#home'}">${tracker ? h`Player <span>Tracker</span>` : h`Mock Draft <span>2027</span>`}</a>
      <nav aria-label="More"><a href="#news">What's new</a><a href="#about">Model and data</a><a href="#sims">Simulations</a><a href="#mine">My Board</a></nav></div>
    <p>${dataStatus().long} ${standingsLine(D.teams)} The draft order is the season so far plus ${(D.teams.sims ?? 2000).toLocaleString('en-US')} simulations of the rest (computed).</p>
    <p>Sources: cfbfastR-data (college stats and rosters), nflverse (drafts, combine, rosters, snaps, contracts, games, trades) and the public big boards: ${boards}. ${D.art?.source ? `Logos and colours: ${D.art.source.replace(/\.$/, '')}.` : ''} Player photos load from ESPN. Not affiliated with the NFL, any team, or any of these sources.</p>`);
}

let updated = null;
function openMore() {
  const st = dataStatus();
  const menu = h`<h3 class="wide">More</h3>
    <ul class="menu">
      <li><a href="#sims">${icon('dice')}<span>Simulations<small>Run hundreds of mock drafts at once</small></span></a></li>
      <li><a href="#standings">${icon('refresh')}<span>Standings<small>Live results and your own records</small></span></a></li>
      <li><a href="#trade">${icon('trade')}<span>Trade calculator<small>What real teams paid for a swap of picks</small></span></a></li>
      <li><a href="#about">${icon('info')}<span>Model and data<small>How it works, sources and tests</small></span></a></li>
      <li><a href="#news">${icon('star')}<span>What's new<small>Everything new in this version</small></span></a></li>
      ${updated ? h`<li><button type="button" id="moreReload">${icon('refresh')}<span>New data ready<small>Reload to use the data from ${date(updated)}</small></span></button></li>` : ''}
    </ul>
    <p class="note">${st.long} ${standingsLine(D.teams)}</p>`;
  const bs = bottomSheet({ content: menu, label: 'More' });
  bs.el.addEventListener('click', e => {
    if (e.target.closest('#moreReload')) { location.reload(); return; }
    if (e.target.closest('a')) bs.close('code');
  });
}

// ---------- boot ----------
async function boot() {
  // Start the live standings now, while the data loads. A failure is handled below, never thrown here.
  const live = fetchGames(DRAFT_YEAR - 1);
  live.catch(() => {});
  const pff = pffClass(); // null when this computer has no PFF files
  try {
    D = await loadData(FILES, { optional: OPTIONAL });
  } catch (e) {
    $('#view').innerHTML = String(h`<div class="oops surface"><h1>Could not load the data.</h1><p class="muted">${e.message}</p>
      <p class="muted">Open the app through a local server (run <code>npm start</code> in the repo), not by double-clicking the file.</p></div>`);
    return;
  }
  useStats(D, await pff);
  D.byId = new Map(D.prospects.map(p => [p.id, p]));
  D.index = new Map(D.prospects.map((p, i) => [p.id, i]));
  store.setClass(D.byId);
  await refreshStandings(D, { live }); // the order and records follow the latest games; falls back to the saved or built-in ones
  followStandings(D);
  initCalls(D);
  restoreSims(D);
  useCached(D);
  if (D.class_built) ROUTES.watch.tab = 'players'; // the tracker lists it among the ways to look at players
  window.__md27 = D; // handy in the console while building screens
  initArt(D);
  initTracker(D);
  loadTracker().then(T => { if (T) store.setLinks(T.links); }).catch(() => null);
  await initFaces();
  install();
  initTips();
  initSearch(D);
  setPill(false);
  renderFoot();
  $('#moreBtn').addEventListener('click', openMore);
  document.addEventListener('md:standings', () => { if (!$('#foot').hidden) renderFoot(); });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('hashchange', route);
  // A screen that changed what it shows (another player to compare) keeps the address in step, without starting over
  document.addEventListener('md:here', e => {
    if (!base) return;
    Object.assign(base, parse(`#${e.detail}`));
    if (!player) history.replaceState(history.state, '', `#${e.detail}`);
  });
  if (!location.hash && await loadTracker()) history.replaceState(null, '', '#players'); // the tracker is the front door when it has data
  await route();
  // warm up the other screens while the user looks at this one
  const idle = window.requestIdleCallback ?? (fn => setTimeout(fn, 600));
  idle(() => ['home', 'board', 'player', 'draft', 'mine', 'teams', 'sims', 'about'].forEach(m => loadMod(m).catch(() => {})));
  startPff({
    busy: text => { if (!updated) setPill(false, text); },
    problem: text => setPill(false, null, text),
    ready() {
      updated = new Date().toISOString().slice(0, 10);
      setPill(updated);
      if (!$('pff-update')) toast('New PFF data is ready.', { ms: 9000, action: { label: 'Show it', run: () => location.reload() } });
    },
  });
  // The app can stay open for days. Coming back to it after some hours reads the standings and the college games again
  let read = Date.now();
  const comeBack = async () => {
    if (document.hidden || Date.now() - read < 6 * 36e5 || document.body.dataset.route === 'mock') return;
    read = Date.now();
    refreshCollege(D);
    try {
      const got = { source: 'live', ...(await fetchGames(DRAFT_YEAR - 1)) };
      if (JSON.stringify(got.games) !== JSON.stringify(D.games?.games)) { D.games = got; await refreshStandings(D, { live: false }); }
    } catch (e) { /* no connection: what is there stays */ }
  };
  document.addEventListener('visibilitychange', comeBack);
  window.addEventListener('focus', comeBack);
  if (isApp) {
    checkForUpdate(D.meta.built).then(b => {
      if (!b) return;
      updated = b;
      setPill(b);
      toast('New data downloaded.', { action: { label: 'Reload', run: () => location.reload() } });
    });
  }
}

boot();
