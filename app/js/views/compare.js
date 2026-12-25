// Side by side (#compare/ID,ID): up to four players from the tracker, the same stats next to each other.
// The logic is ../compare.js. Percentiles come from the leaderboard of each player's own level and season.
import { h, on, icon, raw } from '../ui/dom.js';
import { chips, seg, empty, src } from '../ui/parts.js';
import { ordinal, num, plural, dash } from '../ui/fmt.js';
import { face } from '../ui/face.js';
import { accentStyle } from '../ui/art.js';
import { loadTracker, history, leaders, search, near, mainGroup, posLabel, LEVELS } from '../tracker.js';
import { mark, cell, teamOf, homeOf, head, span } from '../ui/tracker-parts.js';
import { MAX, WHEN, parse, format, picks, setPicks, pickLine, perGame, standing, sample, best, isRole, isCount } from '../compare.js';
import { compareFile, fileName } from '../export.js';
import { exportBtn, save } from '../ui/export.js';
import { store } from '../store.js';
import { loadCombine, TESTS, LOW, event } from '../combine.js';
import { withUnit } from '../ui/combine-parts.js';
import { noData, tabs } from './players.js';

const state = { group: '', per: false, trend: '' };
const isShare = k => k.endsWith('_pct') || k === 'p2s';
const short = name => name.replace(/ \(.*\)$/, '');
const last = name => name.replace(/ (jr|sr|ii|iii|iv|v)\.?$/i, '').split(' ').slice(1).join(' ') || name;

export function view(el, D, arg) {
  let live = true;
  const offs = [];
  el.innerHTML = String(h`<div class="page below-top"><p class="muted">Loading every player…</p></div>`);
  loadTracker().then(T => {
    if (!live) return;
    if (!T) { el.innerHTML = String(noData()); return; }
    screen(el, D, T, arg, () => live, offs);
  });
  return () => { live = false; offs.forEach(f => f()); };
}

function screen(el, D, T, arg, alive, offs) {
  let list = (arg ? parse(arg) : picks()).filter(p => T.byId.has(p.id)), run = 0, players = [], table = null; // table: what the screen shows, for the export
  el.innerHTML = String(h`<div class="page below-top cmp">
    <div class="screen-head"><p class="label">Player tracker</p><h1 class="screen-title">Side by side</h1>
      <p class="lede">Up to ${MAX} players from any season and level, with the same stats next to each other.</p></div>
    <div class="tk-tabs"></div><div class="cmp-when"></div><div class="cmp-cards"></div><div class="cmp-tools"></div><div class="cmp-body"></div></div>`);
  el.querySelector('.tk-tabs').append(tabs('compare'));
  const box = c => el.querySelector(c), cards = box('.cmp-cards'), body = box('.cmp-body');

  const commit = () => {
    setPicks(list);
    document.dispatchEvent(new CustomEvent('md:here', { detail: list.length ? `compare/${format(list)}` : 'compare' }));
    load();
  };
  async function load() {
    const my = ++run;
    try {
      const got = await Promise.all(list.map(async (pick, n) => ({ pick, n, p: T.byId.get(pick.id), seasons: await history(T.byId.get(pick.id), T) })));
      if (my !== run || !alive()) return;
      players = got;
      drawCards(); drawTools(); drawBody(my);
    } catch (e) {
      console.error(e);
      if (my === run && alive()) body.innerHTML = String(empty({ title: 'The numbers could not be read', text: `${e.message}. Open the tracker again to rebuild it.` }));
    }
  }

  // ---------- the players ----------
  const whenOf = x => pickLine(x.seasons, x.pick.s, state.group || mainGroup(x.p.pos), []);
  function drawCards() {
    const presets = WHEN.filter(([k]) => (k === 'nfl' ? players.some(x => x.p.pro.length) : k === 'lc' ? players.some(x => x.p.pro.length) && players.some(x => x.p.fbs.length || x.p.fcs.length)
      : k === 'college' ? players.some(x => x.p.fbs.length || x.p.fcs.length) : true));
    const same = players.length && players.every(x => x.pick.s === players[0].pick.s) ? players[0].pick.s : null;
    box('.cmp-when').replaceChildren(...(players.length ? [seg(presets.map(([value, label]) => ({ value: value || 'latest', label })), same === '' ? 'latest' : same, v => {
      list = list.map(p => ({ ...p, s: v === 'latest' ? '' : v })).filter((p, i, a) => a.findIndex(q => q.id === p.id) === i);
      commit();
    }, 'Which season')] : []));
    cards.style.setProperty('--n', players.length + (players.length < MAX ? 1 : 0));
    cards.innerHTML = String(h`${players.map(x => {
      const at = whenOf(x), prospect = D.byId.get(T.prospectOf.get(x.p.id)), w = at ? { lg: at.lg, f: at.team } : homeOf(x.p), t = teamOf(T, w.lg, w.f);
      const real = x.seasons.filter(s => !s.line.only), opt = (v, label) => h`<option value="${v}" ${v === x.pick.s ? raw('selected') : ''}>${label}</option>`;
      const col = real.filter(s => s.lg !== 'nfl'), pro = real.filter(s => s.lg === 'nfl');
      return h`<article class="cmp-card k${x.n + 1}" style="${raw(accentStyle(t?.c1, t?.c2))}">
        <button type="button" class="icon-btn cmp-x" data-x="${x.n}" aria-label="Remove ${x.p.name}">${icon('close')}</button>
        <div class="cmp-pic">${prospect ? face(prospect, 'cut') : mark(T, w.lg, w.f, 84)}</div>
        <a href="#history/${x.p.id}"><i class="cmp-key" aria-hidden="true">${x.n + 1}</i><b>${x.p.name}</b></a>
        <small>${posLabel(at?.pos ?? x.p.pos)} · ${t?.name ?? ''}</small>
        <select class="select" data-when="${x.n}" aria-label="Season for ${x.p.name}">${opt('', real[0] ? `Latest (${real[0].season})` : 'Latest season')}
          ${pro.length && col.length ? opt('lc', `Last college (${col[0].season})`) : ''}${col.length > 1 ? opt('college', `College career (${plural(col.length, 'season')})`) : ''}${pro.length > 1 ? opt('nfl', `NFL career (${plural(pro.length, 'season')})`) : ''}
          ${real.map(s => opt(`${s.lg}${s.season}`, `${s.season} · ${LEVELS[s.lg]} · ${s.line.t.map(f => teamOf(T, s.lg, f)?.name).join(', ')}`))}</select></article>`;
    })}${players.length < MAX ? h`<div class="cmp-add surface"><label class="label" for="cmpQ">${players.length ? 'Add a player' : 'Start with a player'}</label>
        <div class="search-field">${icon('search')}<input class="input" id="cmpQ" type="search" placeholder="Any name, such as smith ohio state" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="cmpRes" aria-autocomplete="list"></div>
        <div class="cmp-res" id="cmpRes" role="listbox" aria-label="Matching players" hidden></div>
        ${suggested().length ? h`<p class="note">You follow</p><div class="cmp-sug">${suggested().map(p => h`<button type="button" class="btn small ghost" data-pick="${p.id}">${p.name}</button>`)}</div>` : ''}</div>` : ''}`);
    wireAdd();
  }
  const suggested = () => store.get().follow.filter(id => T.byId.has(id) && !list.some(p => p.id === id)).slice(0, 4).map(id => T.byId.get(id));
  const add = id => { if (list.length < MAX && !list.some(p => p.id === id)) { list = [...list, { id, s: sharedWhen() }]; commit(); } };
  const sharedWhen = () => (list.length && ['lc', 'college', 'nfl'].includes(list[0].s) && list.every(p => p.s === list[0].s) ? list[0].s : '');

  function wireAdd() {
    const q = box('#cmpQ'), res = box('#cmpRes');
    if (!q) return;
    let at = -1;
    const close = () => { res.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); };
    const draw = () => {
      const text = q.value.trim();
      if (text.length < 2) { close(); return; }
      let hits = search(T.index, { q: text }, null, (a, b) => T.prospectOf.has(b.id) - T.prospectOf.has(a.id) || b.snaps - a.snaps).filter(p => !list.some(x => x.id === p.id)).slice(0, 8);
      if (!hits.length) hits = near(T.index, text).filter(p => !list.some(x => x.id === p.id));
      at = -1;
      res.innerHTML = String(hits.length ? h`${hits.map((p, i) => { const w = homeOf(p); return h`<button type="button" class="qopt" role="option" id="cmpO${i}" data-pick="${p.id}" aria-selected="false" tabindex="-1">${mark(T, w.lg, w.f, 36)}<span><b>${p.name}</b><small>${head(p)}</small></span><em>${span(p)}</em></button>`; })}` : h`<p class="qnone">No player matches “${text}”.</p>`);
      res.hidden = false; q.setAttribute('aria-expanded', 'true');
    };
    const move = d => {
      const o = [...res.querySelectorAll('.qopt')];
      if (!o.length) return;
      at = (at + d + o.length) % o.length;
      o.forEach((x, i) => x.setAttribute('aria-selected', String(i === at)));
      q.setAttribute('aria-activedescendant', o[at].id); o[at].scrollIntoView({ block: 'nearest' });
    };
    q.addEventListener('input', draw);
    q.addEventListener('focus', draw);
    q.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Escape') { if (!res.hidden) { e.preventDefault(); close(); } }
      else if (e.key === 'Enter') { e.preventDefault(); const o = [...res.querySelectorAll('.qopt')]; (o[at] ?? o[0])?.click(); }
    });
    q.closest('.cmp-add').addEventListener('focusout', e => { if (!e.relatedTarget?.closest('.cmp-add')) close(); });
    res.addEventListener('mousedown', e => e.preventDefault());
    if (list.length === 1 && matchMedia('(hover:hover)').matches) q.focus({ preventScroll: true });
  }

  // ---------- which stats ----------
  function drawTools() {
    const tools = box('.cmp-tools');
    if (!players.length) { tools.replaceChildren(); return; }
    const has = g => players.filter(x => x.seasons.some(s => s.line.s[g])).length, main = mainGroup(players[0].p.pos);
    const groups = Object.keys(T.meta.groups).filter(has).sort((a, b) => (b === main) - (a === main) || (a === 'off') - (b === 'off') || has(b) - has(a));
    if (!groups.includes(state.group) || !state.keep) state.group = groups[0];
    state.keep = true;
    tools.replaceChildren(chips(groups.map(g => ({ value: g, label: T.meta.groups[g].label })), state.group, v => { state.group = v; state.trend = ''; drawBody(run); }, 'Stats'),
      seg([{ value: 'all', label: 'Totals' }, { value: 'per', label: 'Per game' }], state.per ? 'per' : 'all', v => { state.per = v === 'per'; drawBody(run); }, 'Totals or per game'));
    tools.insertAdjacentHTML('beforeend', String(exportBtn()));
  }

  // One line of a table: his name for it, a value for each player, whose are the best, and the percentiles as numbers and as dots on a line
  function row(title, shown, top, pct, tracks) {
    const dots = pct.map((at, n) => ({ n, at })).filter(d => d.at != null).sort((a, b) => a.at - b.at);
    // Dots that would cover each other go one under the other, so every place on the line stays true
    for (let a = 0, z; a < dots.length; a = z) {
      z = a + 1; while (z < dots.length && dots[z].at - dots[z - 1].at < 6.5) z++;
      for (let k = a; k < z; k++) dots[k].y = (k - a - (z - a - 1) / 2) * (z - a > 3 ? 13 : 18);
    }
    return h`<tr role="row">${title}
      ${shown.map((x, n) => h`<td role="cell" class="${top.includes(n) ? 'best' : ''}"><span class="v">${x}</span>${top.includes(n) ? h`<span class="sr"> (best)</span>` : ''}${pct[n] != null ? h`<small>${ordinal(pct[n])}</small>` : ''}</td>`)}
      ${tracks ? h`<td role="cell" class="cmp-track">${dots.length ? h`<span class="cmp-line" role="img" aria-label="Percentiles: ${dots.map(d => `${players[d.n].p.name} ${ordinal(d.at)}`).join(', ')}">${dots.map(d => h`<i class="cmp-key k${d.n + 1}" style="left:${d.at}%;top:calc(50% + ${d.y}px)">${d.n + 1}</i>`)}</span>` : ''}</td>` : ''}</tr>`;
  }
  const ENDS = h`<th role="columnheader" scope="col" class="cmp-track" data-tip="percentile"><span>Percentile</span><small class="cmp-ends"><span>1st</span><span>50th</span><span>99th</span></small></th>`;

  // ---------- at the combine ----------
  async function drawCombine(my) {
    const C = await loadCombine(), sec = box('.cmp-combine');
    if (my !== run || !alive() || !C || !sec) return;
    const rows = players.map(x => C.of(x.p)), did = TESTS.filter(([k]) => rows.some(r => r?.v[k] != null));
    if (!did.length) return;
    const best = k => { const v = rows.map(r => r?.v[k] ?? null).filter(x => x != null), top = LOW.has(k) ? Math.min(...v) : Math.max(...v); return k === 'height' || k === 'weight' || v.length < 2 || v.every(x => x === top) ? [] : rows.flatMap((r, n) => (r?.v[k] === top ? [n] : [])); };
    const score = rows.map(r => r?.score ?? null), high = Math.max(...score.map(x => x ?? 0));
    sec.innerHTML = String(h`<h3>At the combine</h3><table class="cmp-table" role="table" style="--n:${players.length}"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col"><span class="sr">Test</span></th>
        ${players.map((x, i) => h`<th role="columnheader" scope="col"><span><i class="cmp-key k${i + 1}" aria-hidden="true">${i + 1}</i>${last(x.p.name)}</span><small>${rows[i] ? event(rows[i].year) : 'No results'}</small></th>`)}${ENDS}</tr></thead>
      <tbody role="rowgroup">${score.some(x => x != null) ? row(h`<th scope="row" role="rowheader" data-tip="combine.score">Athletic score<small>of 10</small></th>`, score.map(x => (x == null ? dash : h`<b>${num(x, 1)}</b>`)), score.filter(x => x != null).length > 1 ? score.flatMap((x, n) => (x === high ? [n] : [])) : [], score.map(() => null), true) : ''}
        ${did.map(t => row(h`<th scope="row" role="rowheader" data-tip="combine.${t[0]}" data-tip-name="${t[1]}">${t[1]}</th>`, rows.map(r => withUnit(t, r?.v[t[0]] ?? null)), best(t[0]), rows.map(r => r?.pct[t[0]]), true))}</tbody></table>
      <p class="note">${src('published', 'Pro Football Reference')} ${src('computed', 'Percentiles')} at his own position among everybody at the combine since 2000.${rows.some(r => r?.year === 2021) ? ' There was no combine in 2021, so those are pro day results.' : ''}</p>`);
  }

  // ---------- the table ----------
  async function drawBody(my) {
    if (!players.length) { body.innerHTML = String(h`<p class="note cmp-hint">Search for a player above, or press Compare on any player in <a class="u" href="#players">Find a player</a> or on any season in <a class="u" href="#players/stats">Search by stats</a>.</p>`); return; }
    const group = state.group, spec = T.meta.groups[group], cols = spec.cols;
    const lines = players.map(x => pickLine(x.seasons, x.pick.s, group, cols));
    const rows = await Promise.all(lines.map(l => (l?.season && l.v ? leaders(T, group, [{ lg: l.lg, season: l.season }]) : null)));
    if (my !== run || group !== state.group || !alive()) return;
    const place = lines.map((l, i) => (rows[i] ? standing(rows[i], { id: players[i].p.id, ...l }, group, cols, state.per) : null));
    const vals = lines.map(l => (l?.v ? (state.per ? perGame(l.v, l.g, cols) : l.v) : null));
    // A rate only counts as the best with a real sample behind it
    const need = lines.map((l, i) => (rows[i] ? sample(rows[i], group) : null)), kAt = cols.findIndex(c => c[0] === (need.find(Boolean)?.key ?? ''));
    const enough = lines.map((l, i) => !l?.v || !need[i] || (l.v[kAt] ?? 0) >= need[i].min);
    const tracks = place.some(Boolean), one = players.length === 1;
    const line = (c, i) => {
      const v = vals.map(x => x?.[i] ?? null);
      if (v.every(x => x == null || (!x && isRole(group, c[0])))) return '';
      const top = best(v, group, c, enough), game = state.per && isCount(c), dec = game ? (Math.max(...v.map(x => x ?? 0)) < 10 ? 2 : 1) : c[3];
      return row(h`<th scope="row" role="rowheader" data-tip="${group}.${c[0]}" data-tip-name="${c[2]}">${short(c[2])}${game ? h`<small>per game</small>` : ''}</th>`, v.map(x => h`${cell(c[0], x, dec)}${x != null && isShare(c[0]) ? '%' : ''}`), top, place.map(p => p?.pct[c[0]]), tracks);
    };
    const quality = cols.map((c, i) => (isRole(group, c[0]) ? '' : line(c, i))), role = cols.map((c, i) => (isRole(group, c[0]) ? line(c, i) : ''));
    const shown = i => String(quality[i]) || String(role[i]), at = l => (!l ? '' : l.season ? `${l.season} ${LEVELS[l.lg]}` : l.lg === 'nfl' ? 'NFL career' : 'college career');
    table = { group, players: players.map((x, i) => ({ name: x.p.name, when: at(lines[i]), place: !!place[i] })), rows: [...cols.keys()].filter(shown).sort((a, b) => isRole(group, cols[a][0]) - isRole(group, cols[b][0]) || a - b)
      .map(i => { const game = state.per && isCount(cols[i]); return { col: cols[i], game, dec: game ? 2 : cols[i][3], values: vals.map(v => v?.[i] ?? null), pct: place.map(p => p?.pct[cols[i][0]] ?? null) }; }),
    facts: [['Players', players.map((x, i) => `${x.p.name} (${[posLabel(lines[i]?.pos ?? x.p.pos), lines[i] && teamOf(T, lines[i].lg, lines[i].team)?.name, at(lines[i])].filter(Boolean).join(', ')})`).join('; ')], ['Numbers', state.per ? 'Counting stats per game (computed), rates and grades as they are' : 'Totals']] };
    const wide = players.length + (tracks ? 2 : 1), small = lines.map((l, i) => (l?.v && !enough[i] ? players[i].p.name : '')).filter(Boolean);
    const about = l => (!l ? 'Did not play there' : l.season ? `${l.season} · ${LEVELS[l.lg]} · ${plural(l.g, 'game')}` : `${plural(l.years, 'season')} · ${plural(l.g, 'game')}`);
    body.innerHTML = String(h`<section class="cmp-sec"><table class="cmp-table" role="table" style="--n:${players.length}"><thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col"><span class="sr">Stat</span></th>
        ${players.map((x, i) => h`<th role="columnheader" scope="col" data-tip="compare.pick"><span><i class="cmp-key k${i + 1}" aria-hidden="true">${i + 1}</i>${last(x.p.name)}</span><small>${about(lines[i])}</small></th>`)}
        ${tracks ? ENDS : ''}</tr></thead>
      <tbody role="rowgroup">${quality.some(x => String(x)) || role.some(x => String(x)) ? quality : h`<tr role="row"><td role="cell" colspan="${wide}" class="muted">No ${spec.label.toLowerCase()} in what you picked. Choose another season or other stats.</td></tr>`}
        ${role.some(x => String(x)) ? h`<tr role="row" class="cmp-split"><th role="rowheader" scope="rowgroup" colspan="${wide}">Role and workload</th></tr>${role}` : ''}</tbody></table>
      <p class="note">${src('published', 'PFF')} · ${notes(lines, place, small, group, one)}</p></section>
      <section class="cmp-sec cmp-trend"></section><section class="cmp-sec cmp-combine"></section>`);
    drawTrend(group, cols);
    drawCombine(my).catch(console.error);
  }
  function notes(lines, place, small, group, one) {
    const pools = [...new Set(place.map((p, i) => (p ? `${p.n} ${LEVELS[lines[i].lg]} players at ${posLabel(lines[i].pos)} in ${lines[i].season} with at least ${p.min} ${T.meta.groups[group].cols.find(c => c[0] === p.key)[2].toLowerCase()}` : '')).filter(Boolean))];
    return h`${one ? '' : 'The best value is marked, except for role, workload and counts where fewer is better, which mostly show playing time. '}${pools.length ? `Percentiles are computed against ${pools.join('; ')}. ` : ''}${lines.some(l => l && !l.season) ? 'Career rows add up the counting stats and work out the rates from them (computed). They have no grades and no percentiles. ' : ''}${small.length ? `Few plays, so no rate of ${small.join(' or ')} is marked as the best. ` : ''}${state.per ? 'Per game: divided by games played (computed).' : ''}`;
  }

  // ---------- one stat over the seasons ----------
  function drawTrend(group, cols) {
    const sec = box('.cmp-trend'), choices = cols.filter(c => !isRole(group, c[0]) && c[0] !== 'long');
    const c = choices.find(x => x[0] === state.trend) ?? choices[0], at = cols.indexOf(c);
    // College only, NFL only or both, as the picks ask for
    const wants = new Set(players.map(x => { const l = whenOf(x); return l ? (l.lg === 'nfl' ? 'nfl' : 'college') : ''; }).filter(Boolean));
    const series = players.map(x => ({ n: x.n, name: x.p.name, pts: x.seasons.filter(s => !s.line.only && s.line.s[group]?.[at] != null && wants.has(s.lg === 'nfl' ? 'nfl' : 'college')).reverse()
      .map((s, i) => ({ i, y: state.per && isCount(c) ? s.line.s[group][at] / s.line.g : s.line.s[group][at], s })) })).filter(s => s.pts.length);
    const most = Math.max(0, ...series.map(s => s.pts.length));
    if (most < 2) { sec.innerHTML = ''; return; }
    const dec = state.per && isCount(c) ? 1 : c[3];
    sec.innerHTML = String(h`<div class="tk-ghead"><h3>Season by season</h3><select class="select" aria-label="Stat over the seasons">${choices.map(x => h`<option value="${x[0]}" ${x === c ? raw('selected') : ''}>${short(x[2])}</option>`)}</select></div>
      <div class="cmp-chart"></div>
      <div class="tbl dense"><table><thead><tr><th class="l">Season played</th>${series.map(s => h`<th><i class="cmp-key k${s.n + 1}" aria-hidden="true">${s.n + 1}</i>${last(s.name)}</th>`)}</tr></thead>
        <tbody>${Array.from({ length: most }, (_, i) => h`<tr><td class="l">${ordinal(i + 1)}</td>${series.map(s => { const p = s.pts[i]; return h`<td data-tip="${group}.${c[0]}" data-tip-name="${c[2]}">${p ? h`${cell(c[0], p.y, dec)}<small>${p.s.season} ${teamOf(T, p.s.lg, p.s.line.t.at(-1))?.name ?? ''}</small>` : ''}</td>`; })}</tr>`)}</tbody></table></div>`);
    sec.querySelector('select').addEventListener('change', e => { state.trend = e.target.value; drawTrend(group, cols); });
    chart(sec.querySelector('.cmp-chart'), series, most, c, dec);
  }

  function chart(host, series, most, c, dec) {
    const paint = () => {
      const W = Math.max(280, host.clientWidth), H = 230, L = 40, R = W > 560 ? 120 : 14, top = 14, bot = 30;
      const ys = series.flatMap(s => s.pts.map(p => p.y)), lo0 = Math.min(...ys), hi0 = Math.max(...ys), grade = c[0] === 'grade' || c[0].endsWith('_grade');
      const step = nice((hi0 - lo0 || Math.abs(hi0) || 1) / 3), lo = grade ? Math.min(50, Math.floor(lo0 / 10) * 10) : Math.max(lo0 >= 0 ? 0 : -Infinity, Math.floor(lo0 / step) * step), hi = grade ? 100 : Math.ceil(hi0 / step) * step || 1;
      const st = grade ? (hi - lo > 50 ? 20 : 10) : nice((hi - lo) / 4), x = i => L + (W - L - R) * (most === 1 ? 0.5 : i / (most - 1)), y = v => top + (H - top - bot) * (1 - (v - lo) / (hi - lo || 1));
      const ticks = []; for (let v = lo; v <= hi + st / 100; v += st) ticks.push(v);
      // Names at the line ends, pushed apart where they would touch; the numbered keys carry them on a phone
      const ends = series.map(s => ({ s, y: y(s.pts.at(-1).y), x: x(s.pts.at(-1).i) })).sort((a, b) => a.y - b.y);
      ends.forEach((e, i) => { const above = ends.slice(0, i).findLast(o => o.x === e.x); e.ly = above ? Math.max(e.y, above.ly + 16) : e.y; });
      host.innerHTML = String(h`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${c[2]} by season for ${series.map(s => s.name).join(', ')}. The table below has the numbers.">
        ${ticks.map(v => h`<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${num(v, st < 1 ? (st < 0.1 ? 2 : 1) : 0)}</text>`)}
        ${Array.from({ length: most }, (_, i) => h`<text class="ax" x="${x(i)}" y="${H - 8}" text-anchor="middle">${ordinal(i + 1)}${i === 0 && W > 560 ? ' season' : ''}</text>`)}
        <line class="cross" x1="0" x2="0" y1="${top}" y2="${H - bot}" visibility="hidden"/>
        ${series.map(s => h`<g class="k${s.n + 1}"><polyline points="${s.pts.map(p => `${x(p.i).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ')}"/>${s.pts.map(p => h`<circle cx="${x(p.i)}" cy="${y(p.y)}" r="5" class="${p.s.lg === 'nfl' ? 'pro' : ''}"/>`)}</g>`)}
        ${R > 100 ? ends.map(e => h`<text class="end" x="${e.x + 12}" y="${e.ly + 4}">${last(e.s.name)}</text>`) : ''}</svg><div class="cmp-tip" hidden></div>
        ${series.some(s => s.pts.some(p => p.s.lg === 'nfl')) && series.some(s => s.pts.some(p => p.s.lg !== 'nfl')) ? h`<p class="note">Open dots are college seasons, full dots are NFL seasons.</p>` : ''}`);
      const svg = host.querySelector('svg'), cross = svg.querySelector('.cross'), tip = host.querySelector('.cmp-tip');
      const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
      svg.addEventListener('pointermove', e => {
        const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width, i = Math.max(0, Math.min(most - 1, Math.round((px - L) / ((W - L - R) / Math.max(1, most - 1)))));
        const here = series.map(s => ({ s, p: s.pts[i] })).filter(o => o.p).sort((a, b) => b.p.y - a.p.y);
        if (!here.length) { hide(); return; }
        cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
        tip.innerHTML = String(h`<b>${ordinal(i + 1)} season</b>${here.map(o => h`<span><i class="cmp-key k${o.s.n + 1}">${o.s.n + 1}</i>${num(o.p.y, dec)}<small>${o.p.s.season} ${teamOf(T, o.p.s.lg, o.p.s.line.t.at(-1))?.name ?? ''}, ${plural(o.p.s.line.g, 'game')}</small></span>`)}`);
        tip.hidden = false;
        const left = x(i) + 14 + tip.offsetWidth > W ? x(i) - 14 - tip.offsetWidth : x(i) + 14;
        tip.style.transform = `translate(${Math.max(0, left)}px,${top}px)`;
      });
      svg.addEventListener('pointerleave', hide);
    };
    paint();
    let w = host.clientWidth;
    offChart?.disconnect();
    offChart = new ResizeObserver(() => { if (host.clientWidth && Math.abs(host.clientWidth - w) > 2) { w = host.clientWidth; paint(); } });
    offChart.observe(host);
  }
  let offChart = null;
  offs.push(() => offChart?.disconnect());

  offs.push(on(box('.cmp-tools'), 'click', '[data-export]', () => { if (table) save(fileName('compare', ...table.players.map(p => last(p.name))), compareFile(T, table), 'this comparison'); }),
    on(cards, 'click', '[data-x]', (e, b) => { list = list.filter((_, i) => i !== +b.dataset.x); commit(); }),
    on(cards, 'click', '[data-pick]', (e, b) => add(+b.dataset.pick)),
    on(cards, 'change', '[data-when]', (e, x) => { list = list.map((p, i) => (i === +x.dataset.when ? { ...p, s: x.value } : p)); commit(); }));
  state.keep = false;
  commit();
}

const nice = v => { const p = 10 ** Math.floor(Math.log10(v || 1)), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };
