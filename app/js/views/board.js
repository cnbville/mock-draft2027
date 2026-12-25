// Big Board: the 700 or so players most likely to be drafted, as mockup C's glass rows.
//
// Everything the old table had: search by name or school, position filter, level filter (Power 4, Group of 5, FCS), a filter for who is on a
// public board, enters for sure, may stay or plays in an all-star game, sort by any figure (both ways), a star per row for My Board, the three public board
// ranks, model rank, chance to declare, mock ranges and round 1 chance from simulated drafts (200 on demand, or the
// latest run from anywhere in the app), and flags. New: expected pick and chance drafted as columns, and filters kept for the session.
//
// Who rose and who fell on the public boards (moves.js) is a sort order: it adds its own column, and the ranks before and after under each name.
// How deep each position is next to the last ten drafts (depth.js) folds out above the filters; #board/depth opens it.
//
// Columns follow the width: all of them on a wide window, fewer on a laptop or tablet, and on a phone one column
// (the one you sort by, else expected pick). Rows render in batches as you scroll, so the long list stays smooth.

import { h, raw, icon, on } from '../ui/dom.js';
import { face } from '../ui/face.js';
import { playerStyle } from '../ui/art.js';
import { classShort, canStay, entersText, reported, GAME, date, ht, wt, pct, int, posName, posPlural, POS_ORDER, dash } from '../ui/fmt.js';
import { starBtn, chips, src, ring, setRing, empty } from '../ui/parts.js';
import { fromPffModel } from '../stats.js';
import { matcher } from '../names.js';
import { shared } from './shared.js';
import { runSims } from '../ui/sims-run.js';
import { exportBtn, save } from '../ui/export.js';
import { fileName } from '../export.js';
import { classFile } from '../class-export.js';
import { moveOf, moveText, spanText, sinceText } from '../moves.js';
import { depthOf, depthText, cellText } from '../depth.js';
import { loadTracker } from '../tracker.js';
import { openClass } from './players.js';

const KEY = 'md27.board';          // sessionStorage: filters and sort, kept for this session only
const FIRST = 60, MORE = 120;      // rows in the first paint, then per batch
const LEVELS = ['Power 4', 'Group of 5', 'FCS'];
const SHOW = [['all', 'All players', () => true], ['board', 'On a public board', p => p.consensus_rank != null], ['in', 'Enter for sure', p => !canStay(p) && p.p_declare > 0], ['may', 'May stay in college', canStay],
  ['senior_bowl', 'Senior Bowl', p => p.invite === 'senior_bowl'], ['shrine', 'Shrine Bowl', p => p.invite === 'shrine']];

// The Big Board opens in this order next time, for a link from another screen
export const openSorted = sort => saveState({ ...loadState(), q: '', g: 'All', lvl: 'All', show: 'all', sort, dir: null });

function loadState() {
  try { return JSON.parse(sessionStorage.getItem(KEY)) ?? {}; } catch (e) { return {}; }
}
function saveState(s) {
  try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage blocked: filters just aren't kept */ }
}

export function view(el, D, arg) {
  const P = D.prospects, depth = depthOf(D);
  const boards = D.meta.boards ?? [], staying = D.meta.staying ?? [];
  const sim = p => shared.sims?.summary?.[D.index.get(p.id)];
  const r0 = v => (v == null ? null : Math.round(v));
  const since = sinceText(D), moves = new Map(since ? P.map(p => [p.id, moveOf(D, p)]) : []);

  // Sort options. dir 1 = low first (ranks, picks), -1 = high first (chances, size). Nulls always go last.
  const SORTS = [
    { k: 'board', label: 'Board', get: p => p.board_rank, dir: 1, rank: true },
    { k: 'cons', label: 'Consensus', get: p => p.consensus_rank, dir: 1, rank: true },
    ...boards.map((b, i) => ({ k: `b${i}`, label: b.label, get: p => p.board_ranks?.[b.label], dir: 1, rank: true })),
    ...(since ? [{ k: 'moved', label: `Rise or fall since ${since}`, get: p => moves.get(p.id)?.up, dir: -1 }] : []),
    { k: 'model', label: 'Model rank', get: p => p.model_rank, dir: 1, rank: true },
    { k: 'exp', label: 'Expected pick', get: p => p.mid_pick, dir: 1 },
    { k: 'drafted', label: 'Chance drafted', get: p => p.p_taken, dir: -1 },
    { k: 'declare', label: 'Chance declares', get: p => p.p_declare, dir: -1 },
    { k: 'mock', label: 'Mock range (middle pick)', get: p => sim(p)?.p50, dir: 1, sims: true },
    { k: 'r1', label: 'Chance of round 1 in mocks', get: p => sim(p)?.r1, dir: -1, sims: true },
    { k: 'flags', label: 'Flags', get: p => p.flags?.length || null, dir: -1 },
    { k: 'ht', label: 'Height', get: p => p.height || null, dir: -1 },
    { k: 'wt', label: 'Weight', get: p => p.weight || null, dir: -1 },
    { k: 'class', label: 'Class', get: p => p.class_year, dir: 1 },
    { k: 'name', label: 'Name', get: p => p.name, dir: 1 },
    { k: 'school', label: 'School', get: p => p.school, dir: 1 },
  ];
  const sortBy = k => SORTS.find(s => s.k === k) ?? SORTS[0];

  // Columns. tier: xl = wide windows only, lg = laptop and up, md = tablet and up, xb = the single public boards, which make room for the
  // simulations on a laptop. The sorted column always shows. own: only when it is the sorted one.
  const COLS = [
    { k: 'cons', label: 'Consensus', tier: 'md', v: p => p.consensus_rank ?? dash },
    ...boards.map((b, i) => ({ k: `b${i}`, label: b.short, title: b.label, tier: 'xb', v: p => p.board_ranks?.[b.label] ?? dash })),
    { k: 'moved', label: 'Moved', tier: 'md', m: true, own: true, v: p => { const m = moves.get(p.id); return m ? h`<span class="${m.up > 0 ? 'bd-up' : m.up < 0 ? 'bd-down' : ''}">${spanText(m)}</span>` : dash; } },
    { k: 'model', label: 'Model', tier: 'lg', v: p => p.model_rank ?? dash },
    { k: 'exp', label: 'Exp. pick', tier: 'md', v: p => r0(p.mid_pick) ?? dash },
    { k: 'drafted', label: 'Drafted', tier: 'lg', v: p => pct(p.p_taken) },
    { k: 'declare', label: 'Declares', tier: 'md', v: p => (p.decision ? h`<span title="${reported(p.decision)}">${entersText(p)}</span>` : entersText(p)) },
    { k: 'mock', label: 'Mock range', tier: 'xl', w: true, sims: true, v: p => { const s = sim(p); return s?.p50 ? `${s.p10}–${s.p90}` : dash; } },
    { k: 'r1', label: 'Round 1', tier: 'lg', sims: true, v: p => { const s = sim(p); return s ? pct(s.r1) : dash; } },
    { k: 'flags', label: 'Flags', tier: 'xl', n: true, v: p => p.flags?.length ? h`<span class="bd-flag" title="${p.flags.join('\n')}">${icon('info')}${p.flags.length}</span>` : '' },
  ];
  const colKeys = new Set(COLS.map(c => c.k));

  // ---------- state ----------
  const groups = POS_ORDER.filter(g => P.some(p => p.group === g));
  const saved = loadState();
  const S = {
    q: typeof saved.q === 'string' ? saved.q : '',
    g: groups.includes(saved.g) ? saved.g : 'All',
    lvl: LEVELS.includes(saved.lvl) ? saved.lvl : 'All',
    show: SHOW.some(([k]) => k === saved.show) ? saved.show : 'all',
    sort: SORTS.some(s => s.k === saved.sort) ? saved.sort : 'board',
    dir: saved.dir === 1 || saved.dir === -1 ? saved.dir : null,
  };
  const dirOf = () => S.dir ?? sortBy(S.sort).dir;

  const countBy = some => ({ All: some.length, ...Object.fromEntries(groups.map(g => [g, some.filter(p => p.group === g).length])) }), counts = countBy(P);
  const posChips = chips([{ value: 'All', label: 'All', count: P.length }, ...groups.map(g => ({ value: g, label: g, count: counts[g] }))],
    S.g, v => { S.g = v; update(); }, 'Position');
  posChips.classList.add('bd-chips');
  posChips.querySelectorAll('button[data-v]').forEach(b => { if (b.dataset.v !== 'All') b.title = posName(b.dataset.v); });

  const boardDates = boards.map(b => `${b.short} ${String(b.date ?? '').replace(/^fetched /, '')}`).join(', ');

  el.innerHTML = String(h`<div class="page below-top">
    <header class="screen-head">
      <p class="label">Big Board</p>
      <h1 class="screen-title">The 2027 class</h1>
      <p class="lede">The ${P.length} players most likely to be drafted in April 2027. The Board rank is what the AI teams start from: four fifths the public boards, one fifth the draft model. The star adds a player to My Board.</p>
      <p class="bd-legend">
        ${src('published', `Consensus and ${boards.map(b => b.short).join(', ')}: public boards (${boardDates})`)}
        ${src('computed', `Model rank: the draft model, ${fromPffModel() ? 'made from your PFF files' : 'made from free college stats'}. Board, expected pick and chance drafted: the public boards and the model`)}
        ${src('estimated', 'Chance declares: from who came back in past years, until he has said so')}
      </p>
      ${staying.length ? h`<details class="bd-out"><summary>${icon('down')}${staying.length} players from the public boards play on in college and are left out</summary>
        <ul>${staying.map(p => h`<li><b>${p.rank}</b><span>${p.name}<small>${p.group} · ${p.school} · ${reported(p)}</small></span></li>`)}</ul>
        <p class="note">The number is his place on the boards before he was taken out. As of ${date(D.meta.decided_by)}.</p></details>` : ''}
      ${depth ? h`<details class="bd-out bd-depth" ${arg === 'depth' ? raw('open') : ''}><summary>${icon('down')}<span><b>How deep each position is.</b> ${depthText(depth)}</span></summary>${depthTable(depth, D.class_depth)}</details>` : ''}
    </header>
    <div class="bd-bar glass" role="search" aria-label="Filter the Big Board">
      <div class="bd-row1">
        <label class="search-field bd-q">${icon('search')}<span class="sr">Search by name or school</span>
          <input class="input" type="search" id="bdQ" placeholder="Search name or school" autocomplete="off" spellcheck="false" value="${S.q}"></label>
        <label class="bd-sort"><span class="bd-lab">Sort</span>
          <select class="select" id="bdSort" aria-label="Sort by">${SORTS.map(s => h`<option value="${s.k}" ${s.k === S.sort ? raw('selected') : ''} ${s.sims && !shared.sims ? raw('disabled') : ''}>${s.label}</option>`)}</select></label>
        <button type="button" class="btn small glass bd-dir" id="bdDir"></button>
        <label class="bd-lvl"><span class="sr">Level</span>
          <select class="select" id="bdLvl" aria-label="Level">${['All', ...LEVELS].map(l => h`<option value="${l}" ${l === S.lvl ? raw('selected') : ''}>${l === 'All' ? 'All levels' : l}</option>`)}</select></label>
        <label class="bd-lvl"><span class="sr">Which players</span>
          <select class="select" id="bdShow" aria-label="Which players">${SHOW.map(([k, l, on]) => h`<option value="${k}" ${k === S.show ? raw('selected') : ''}>${k === 'all' ? l : `${l} (${P.filter(on).length})`}</option>`)}</select></label>
      </div>
      <div class="bd-chipslot"></div>
    </div>
    <div class="bd-meta">
      <p class="bd-count" id="bdCount" aria-live="polite"></p>
      <div class="bd-sims">
        <span class="bd-ring" hidden>${ring(0, { size: 22, width: 4, label: 'Simulating drafts' })}</span>
        <span id="bdSimInfo" class="src computed"></span>
        <button type="button" class="btn small glass" id="bdRun">${icon('refresh')}Run 200 mock drafts</button>
        ${exportBtn('glass')}
        <button type="button" class="btn small glass" id="bdNums" hidden></button>
      </div>
    </div>
    <div class="rows bd-rows" id="bdRows"></div>
    <div class="bd-more" id="bdMore" aria-hidden="true"></div>
  </div>`);

  el.querySelector('.bd-chipslot').append(posChips);
  const q = el.querySelector('#bdQ'), sortSel = el.querySelector('#bdSort'), dirBtn = el.querySelector('#bdDir');
  const lvl = el.querySelector('#bdLvl'), show = el.querySelector('#bdShow');
  const rowsEl = el.querySelector('#bdRows'), more = el.querySelector('#bdMore'), countEl = el.querySelector('#bdCount');
  const runBtn = el.querySelector('#bdRun'), simInfo = el.querySelector('#bdSimInfo'), ringBox = el.querySelector('.bd-ring');

  // ---------- rows ----------
  function rowHtml(p, phoneKey) {
    const s = sortBy(S.sort);
    const n = s.rank ? s.get(p) : p.board_rank;
    const numLabel = s.rank ? s.label : 'Board';
    const moved = s.k === 'moved' && moves.get(p.id);
    const sub = (moved ? [p.group, p.school, moveText(moved)] : [p.group, p.school, classShort(p.class_year), p.height ? `${ht(p.height)}, ${wt(p.weight)}` : '', GAME[p.invite]]).filter(Boolean).join(' · ');
    return h`<div class="prow bd-r" style="${raw(playerStyle(p))}">
      <span data-tip="board.num" class="num ${n != null && n >= 100 ? 'small-num' : ''}" title="${numLabel} rank">${n ?? dash}</span>${face(p, 'round')}
      <span class="who"><a class="stretch" href="#player/${p.id}" aria-label="${p.name}, ${posName(p.group)}, ${p.school}. ${numLabel} rank ${n ?? 'none'}.">${p.name}</a><small>${sub}</small></span>
      <span class="cols">${COLS.filter(c => (!c.sims || shared.sims) && (!c.own || c.k === S.sort)).map(c => h`<span class="col t-${c.tier}${c.w ? ' w' : ''}${c.m ? ' m' : ''}${c.n ? ' n' : ''}${c.k === S.sort ? ' on' : ''}${c.k === phoneKey ? ' ph' : ''}"${c.title ? raw(` title="${c.title}"`) : ''}>${c.label}<b>${c.v(p)}</b></span>`)}${starBtn(p.id, p.name)}</span>
    </div>`;
  }

  let list = [], shown = 0;
  function filtered(everyPosition = false) {
    const hit = S.q.trim() && matcher(S.q), [, , shows] = SHOW.find(([k]) => k === S.show);
    const out = P.filter(p => (everyPosition || S.g === 'All' || p.group === S.g) && (S.lvl === 'All' || p.level === S.lvl) &&
      shows(p) && (!hit || hit(`${p.name} ${p.school}`)));
    if (everyPosition) return out;
    const { get } = sortBy(S.sort), d = dirOf();
    return out.sort((a, b) => {
      const x = get(a), y = get(b);
      const nx = x == null || x === '', ny = y == null || y === '';
      if (nx || ny) return nx === ny ? a.board_rank - b.board_rank : nx ? 1 : -1;
      const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
      return c ? c * d : a.board_rank - b.board_rank;
    });
  }

  function append(k) {
    if (shown >= list.length) return;
    const phoneKey = colKeys.has(S.sort) ? S.sort : 'exp';
    const next = list.slice(shown, shown + k);
    rowsEl.insertAdjacentHTML('beforeend', next.map(p => String(rowHtml(p, phoneKey))).join(''));
    shown += next.length;
    more.hidden = shown >= list.length;
    // The observer reports only when the end of the list comes into view. After a new sort it may still be there, so ask again.
    if (io && !more.hidden) { io.unobserve(more); io.observe(more); }
  }

  function draw() {
    list = filtered();
    shown = 0;
    rowsEl.innerHTML = '';
    rowsEl.classList.toggle('sims', !!shared.sims);
    posChips.counts(countBy(filtered(true)));
    if (!list.length) {
      rowsEl.innerHTML = String(empty({ title: 'No players match', text: 'Try another position or level, or clear the search.', iconName: 'search',
        action: '<button type="button" class="btn small glass" id="bdClear">Clear the filters</button>' }));
      more.hidden = true;
    } else append(FIRST);
    const what = S.g === 'All' ? (list.length === 1 ? 'player' : 'players') : (list.length === 1 ? posName(S.g) : posPlural(S.g)).toLowerCase();
    countEl.textContent = list.length === P.length ? `All ${int(P.length)} players, by ${sortLabel()}.` : `${int(list.length)} ${what} of ${int(P.length)}, by ${sortLabel()}.`;
  }

  // A call of yours on a page over this one: the same rows, up to date
  const onCalls = () => { if (!list.length) return; list = filtered(); shown = Math.min(Math.max(shown, FIRST), list.length); const key = colKeys.has(S.sort) ? S.sort : 'exp'; rowsEl.innerHTML = list.slice(0, shown).map(p => String(rowHtml(p, key))).join(''); };
  document.addEventListener('md:calls', onCalls);

  function sortLabel() {
    const s = sortBy(S.sort);
    const name = s.k === 'board' ? 'Board rank' : /^b\d/.test(s.k) ? `the ${s.label} rank` : s.k === 'cons' ? 'consensus rank' : s.k === 'moved' ? `the move on the public boards since ${since}` : s.label.toLowerCase();
    return `${name}, ${dirText(s, dirOf())}`;
  }
  function dirText(s, d) {
    if (['name', 'school'].includes(s.k)) return d === 1 ? 'A to Z' : 'Z to A';
    if (s.k === 'moved') return d === -1 ? 'risers first' : 'fallers first';
    if (s.rank || ['exp', 'mock', 'class'].includes(s.k)) return d === 1 ? 'lowest first' : 'highest first';
    return d === -1 ? 'highest first' : 'lowest first';
  }

  function syncDir() {
    const s = sortBy(S.sort), d = dirOf();
    dirBtn.innerHTML = String(h`${icon(d === 1 ? 'up' : 'down')}<span>${dirText(s, d)}</span>`);
    dirBtn.setAttribute('aria-label', `Order: ${dirText(s, d)}. Press to reverse.`);
  }

  // With the tracker: one position's PFF numbers next to each other
  const nums = el.querySelector('#bdNums');
  let hasPff = false, live = true;
  const syncNums = () => { nums.hidden = !hasPff || S.g === 'All'; if (!nums.hidden) nums.innerHTML = String(h`${icon('compare')}PFF numbers of the ${posPlural(S.g).toLowerCase()}`); };
  loadTracker().catch(() => null).then(T => { if (live && T) { hasPff = true; syncNums(); } });
  nums.addEventListener('click', () => { openClass(S.g); location.hash = '#players/stats'; });

  function update() {
    saveState(S);
    syncDir();
    syncNums();
    draw();
    // Scrolled down in the old list: start at the top of the new one, right under the filter bar.
    const bar = el.querySelector('.bd-bar'), from = el.querySelector('.bd-meta'), gap = from.getBoundingClientRect().top - bar.getBoundingClientRect().bottom;
    if (gap < 0) scrollBy({ top: gap - 12, behavior: 'instant' });
  }

  // ---------- inputs ----------
  q.addEventListener('input', () => { S.q = q.value; update(); });
  sortSel.addEventListener('change', () => { S.sort = sortSel.value; S.dir = null; update(); });
  dirBtn.addEventListener('click', () => { S.dir = -dirOf(); update(); });
  lvl.addEventListener('change', () => { S.lvl = lvl.value; update(); });
  show.addEventListener('change', () => { S.show = show.value; update(); });
  const offExport = on(el, 'click', '[data-export]', () => {
    const label = SHOW.find(([k]) => k === S.show)[1], what = [S.g !== 'All' && S.g, S.lvl !== 'All' && S.lvl, S.show !== 'all' && label, S.q.trim()].filter(Boolean);
    save(fileName('big board', ...what), classFile(D, list, [['Position', S.g === 'All' ? 'All' : posName(S.g)], ['Level', S.lvl], ['Which players', label], ...(S.q.trim() ? [['Search', S.q.trim()]] : []), ['Sorted by', sortLabel()]]), `${int(list.length)} player${list.length === 1 ? '' : 's'}`);
  });
  const offDepth = on(el, 'click', '[data-depth]', (e, b) => {
    posChips.set(S.g = b.dataset.depth); update();
    el.querySelector('.bd-bar').scrollIntoView({ block: 'start' });
  });
  const offClear = on(el, 'click', '#bdClear', () => {
    Object.assign(S, { q: '', g: 'All', lvl: 'All', show: 'all' });
    q.value = ''; lvl.value = 'All'; show.value = 'all'; posChips.set('All');
    update();
    q.focus();
  });

  // progressive rendering: the next batch loads well before the end comes into view
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) append(MORE); }, { rootMargin: '1400px 0px' }) : null;
  if (io) io.observe(more); else append(P.length);

  // ---------- simulated drafts ----------
  function setSimInfo() {
    if (shared.running) return;
    ringBox.hidden = true;
    runBtn.disabled = false;
    simInfo.textContent = shared.sims ? `Mock range and round 1 chance from ${int(shared.sims.n)} simulated drafts in this browser.`
      : 'Run 200 mock drafts to add each player\'s range and round 1 chance. They run in the background.';
    for (const o of sortSel.options) if (sortBy(o.value).sims) o.disabled = !shared.sims;
  }
  const listener = ev => {
    if (ev.progress != null) {
      ringBox.hidden = false;
      runBtn.disabled = true;
      setRing(ringBox.querySelector('.ring'), ev.progress, `Simulating drafts, ${Math.round(ev.progress * 100)}%`);
      simInfo.textContent = `Simulating drafts… ${Math.round(ev.progress * 100)}%`;
    }
    if (ev.done) { setSimInfo(); draw(); }
  };
  shared.listeners.add(listener);
  runBtn.addEventListener('click', () => { runBtn.disabled = true; runSims(D); });

  if (sortBy(S.sort).sims && !shared.sims) { S.sort = 'board'; S.dir = null; sortSel.value = 'board'; }
  syncDir();
  setSimInfo();
  if (shared.running) listener({ progress: 0 });
  draw();

  return () => {
    io?.disconnect();
    live = false;
    offClear(); offExport(); offDepth();
    shared.listeners.delete(listener);
    document.removeEventListener('md:calls', onCalls);
  };
}

// The class next to the last ten drafts. Every bar of a column has the same scale, so the positions compare too
function depthTable(rows, C) {
  const top = C.first.map((_, i) => Math.max(...rows.flatMap(r => [r.at[i].now, r.at[i].most]))), at = (v, i) => `${(100 * v / top[i]).toFixed(1)}%`;
  return h`<p class="bd-dkey"><span><i class="now"></i>2027 class</span><span><i class="span"></i>The last ten drafts, from the fewest to the most</span><span><i class="mid"></i>Their average</span></p>
    <div class="tbl"><table><thead><tr><th class="l">Position</th>${C.first.map((n, i) => h`<th class="l" data-tip="depth">First ${n}<small>${i ? `rounds 1 to ${i + 1}` : 'round 1'}</small></th>`)}<th class="l bd-first">First on the boards</th></tr></thead>
    <tbody>${rows.map(r => h`<tr><td class="l"><button type="button" class="bd-pos" data-depth="${r.group}" title="Show only them on the board below">${posPlural(r.group)}</button></td>
      ${r.at.map((x, i) => h`<td class="l" data-tip="depth" title="${cellText(r.group, x)}"><b class="${x.off > 0 ? 'bd-up' : x.off < 0 ? 'bd-down' : ''}">${x.now.toFixed(1)}${x.off ? icon(x.off > 0 ? 'up' : 'down') : ''}</b> <small>usually ${x.usual.toFixed(1)}</small>
        <span class="bd-strip" aria-hidden="true"><i class="span" style="left:${at(x.least, i)};right:calc(100% - ${at(x.most, i)})"></i><i class="mid" style="left:${at(x.usual, i)}"></i><i class="now" style="left:${at(x.now, i)}"></i></span></td>`)}
      <td class="l bd-first">${r.best.map((p, k) => h`${k ? ', ' : ''}<a class="u" href="#player/${p.id}">${p.name}</a>\u00a0${p.consensus_rank}`)}</td></tr>`)}</tbody></table></div>
    <p class="note">${src('computed', `This class: the order of the public boards. Someone who may stay in college counts by his chance to enter, so there are parts of players.`)} ${src('published', `The drafts of ${C.years[0]} to ${C.years.at(-1)}: Pro Football Reference, at the position each player had before his draft.`)}</p>
    <p class="note">An arrow marks a position further from the average than boards this long before a draft are off by themselves. In the last two years four in five of those were still on that side on draft day, at about half the distance (estimated from four boards).</p>`;
}
