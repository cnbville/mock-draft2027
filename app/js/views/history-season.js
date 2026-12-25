// One season up close, on a player's history (views/history.js): where he ranks at his position, a chart of his games over the table with them,
// the strong opponents apart (js/splits.js), his best numbers among all seasons in the files (js/compare.js ever), the players who were drafted (js/tiers.js), and the past seasons that look most like it (js/similar.js).
import { h, raw, on } from '../ui/dom.js';
import { src, statTiles } from '../ui/parts.js';
import { date, num, ordinal, plural, dash } from '../ui/fmt.js';
import { leaders, weekLabel, result, posLabel, confOf, LEVELS } from '../tracker.js';
import { standing, sample, ever, isCount } from '../compare.js';
import { alike, profile } from '../similar.js';
import { against, strongWords } from '../splits.js';
import { tiers } from '../tiers.js';
import { nice } from '../scatter.js';
import { pickText } from '../past-drafts.js';
import { mark, cell, tint, teamOf, teamLink } from '../ui/tracker-parts.js';

const RANKS = 10, FIRST = 8, MORE = 12, CLOSEST = 20;
const short = name => name.replace(/ \(.*\)$/, '');
const mean = list => list.reduce((a, b) => a + b, 0) / list.length;

// host gets the three sections. pick(season, group) shows one; on(name) is called when he chooses another season in the list
export function upClose(host, { T, D, p, past, seasons, names }) {
  const list = seasons.filter(s => s.line.w || Object.keys(s.line.s).length);
  let at = list.find(s => !s.line.only) ?? list[0], group = '', stat = '', run = 0, sees = null, resize = null, shown = FIRST, like = null;
  host.innerHTML = String(h`<section class="tk-up" ${list.length ? '' : raw('hidden')}><div class="tk-ghead"><h3>One season up close</h3>
      <select class="select" id="tkYear" aria-label="Season">${list.map((s, i) => h`<option value="${i}" ${s === at ? raw('selected') : ''}>${s.season} · ${s.line.only ? 'All-star game' : LEVELS[s.lg]} · ${names(T, s)}</option>`)}</select></div>
      <div class="tk-ranks"></div><div class="tk-ghead tk-gtop"><h4>Game by game</h4><select class="select" id="tkStat" aria-label="Stat in the chart"></select></div>
      <div class="tk-chart k1"></div><div class="tbl" id="tkGames"></div><div class="tk-split"></div></section>
    <section class="tk-ever"></section><section class="tk-tiers"></section><section class="tk-like"></section>`);
  const box = s => host.querySelector(s), year = box('#tkYear'), stats = box('#tkStat'), chart = box('.tk-chart');
  const spec = () => T.meta.groups[group], colOf = k => spec().cols.find(c => c[0] === k), valueOf = (s, k) => s.line.s[group]?.[spec().cols.findIndex(c => c[0] === k)] ?? null;

  // ---------- where he ranks ----------
  async function drawRanks(my) {
    const el = box('.tk-ranks'), v = at.line.s[group], cols = spec().cols, pos = at.line.pos, about = `${LEVELS[at.lg]} players at ${posLabel(pos)} in ${at.season}`;
    el.innerHTML = '';
    if (!v || at.line.only) return;
    const rows = await leaders(T, group, [{ lg: at.lg, season: at.season }]);
    if (my !== run) return;
    const got = standing(rows, { id: p.id, pos, g: at.line.g, v }, group, cols);
    if (!got) { el.innerHTML = String(h`<p class="note">Too few ${about} have enough plays for a ranking.</p>`); return; }
    const made = profile(group, pos), first = [...made?.good ?? [], ...made?.made ?? []], keys = [...first, ...cols.map(c => c[0]).filter(k => !first.includes(k))].filter(k => got.pct[k] != null).slice(0, RANKS);
    const few = (valueOf(at, got.key) ?? 0) < got.min, plays = colOf(got.key)[2].toLowerCase();
    el.innerHTML = String(h`<h4>Where he ranks</h4><div class="tk-pcts" style="--rows:${Math.ceil(keys.length / 2)}">${keys.map(k => { const c = colOf(k), n = got.pct[k];
      return h`<div class="tk-pct"><span data-tip="${group}.${k}" data-tip-name="${c[2]}">${short(c[2])}</span><b>${cell(k, valueOf(at, k), c[3])}</b><i data-tip="percentile" role="img" aria-label="${ordinal(n)} percentile"><s style="width:${n}%"></s></i><em data-tip="percentile">${ordinal(n)}</em></div>`; })}</div>
      <p class="note">${src('computed', 'Percentiles')} against ${num(got.n)} ${about} with at least ${got.min} ${plays}.${few ? ` He has ${num(valueOf(at, got.key) ?? 0)}, so his rates say little.` : ''} <a class="u" href="#compare/${p.id}.${at.lg}${at.season}">Every stat</a></p>`);
  }

  // ---------- his games ----------
  const games = () => (at.line.w ?? []).filter(x => x[7][group]);
  function drawGames() {
    const cols = spec().game.map(colOf), rows = games(), table = box('#tkGames');
    box('.tk-gtop').hidden = chart.hidden = !rows.length || !cols.length;
    if (!cols.length || !rows.length) {
      table.innerHTML = String(h`<p class="muted">${cols.length ? `No ${spec().label.toLowerCase()} in the ${at.season} games.` : `${spec().label} is kept by season only.`}</p>`);
      return;
    }
    // A chart takes two games and a stat that isn't zero in all of them
    const drawn = rows.length < 2 ? [] : cols.filter(c => { const i = spec().game.indexOf(c[0]); return rows.some(r => r[7][group][i]); });
    stats.hidden = !drawn.length;
    if (!drawn.some(c => c[0] === stat)) stat = drawn[0]?.[0] ?? spec().game[0];
    stats.innerHTML = String(h`${drawn.map(c => h`<option value="${c[0]}" ${c[0] === stat ? raw('selected') : ''}>${short(c[2])}</option>`)}`);
    table.innerHTML = String(h`<table><thead><tr><th class="l">Date</th><th class="l">Week</th><th class="l">Opponent</th><th class="l">Result</th>${cols.map(c => h`<th data-tip="${group}.${c[0]}" data-tip-name="${c[2]}">${c[1]}</th>`)}</tr></thead>
      <tbody>${rows.map(([wk, , opp, home, day, us, them, st]) => h`<tr><td class="l">${day ? date(day) : ''}</td><td class="l">${weekLabel(at.lg, wk)}</td>
        <td class="l">${opp ? teamLink(T, at.lg, at.season, opp, h`${mark(T, at.lg, opp, 24)}<b>${home ? 'vs' : 'at'} ${teamOf(T, at.lg, opp)?.name ?? 'Unknown'}</b>`) : 'Unknown'}</td><td class="l">${result(us, them)}</td>
        ${cols.map(([k, , , d], i) => h`<td>${cell(k, st[group][i], d)}</td>`)}</tr>`)}</tbody></table>`);
    drawChart();
  }

  // ---------- the strong opponents apart ----------
  function drawSplit() {
    const el = box('.tk-split'), level = seasons.filter(s => s.lg === at.lg && s.line.w), one = against(T, [at], group), many = level.length > 1 ? against(T, level, group) : null;
    const both = x => x?.strong.games && x.rest.games;
    if (!both(one) && !both(many)) { el.innerHTML = ''; return; }
    const strong = strongWords(at.lg), { cols } = one ?? many, row = (when, who, side) => h`<tr><td class="l">${when}</td><td class="l">${who}</td><td>${side.games}</td>${cols.map((c, i) => h`<td>${cell(c[0], side.v[i], c[3])}</td>`)}</tr>`;
    const pair = (when, x) => (x ? h`${x.strong.games ? row(when, strong[0].toUpperCase() + strong.slice(1), x.strong) : ''}${x.rest.games ? row(when, 'All other teams', x.rest) : ''}` : '');
    const left = (one ?? many).unknown;
    el.innerHTML = String(h`<h4 data-tip="strong opponents">Against ${strong}</h4><div class="tbl"><table><thead><tr><th class="l">Season</th><th class="l">Opponents</th><th>G</th>${cols.map(c => h`<th data-tip="${group}.${c[0]}" data-tip-name="${c[2]}">${c[1]}</th>`)}</tr></thead>
      <tbody>${pair(at.season, one)}${pair(`${level.at(-1)?.season}-${level[0]?.season}`, many)}</tbody></table></div>
      <p class="note">${src('computed', 'Added up')} from his games. A grade here is the average of his game grades, each counted by how much he played, so compare the two rows with each other.${left ? ` ${plural(left, 'game')} against an unknown opponent ${left === 1 ? 'is' : 'are'} left out.` : ''}</p>`);
  }

  // One bar per game, and a line for the season: the number itself for grades and rates, the average game for counting stats
  function drawChart() {
    const c = colOf(stat), i = spec().game.indexOf(stat), rows = games(), count = isCount(c), whole = valueOf(at, stat);
    const line = whole == null || at.line.only ? null : count ? whole / at.line.g : whole, dec = count ? 1 : c[3], grade = stat === 'grade' || stat.endsWith('_grade');
    const v = rows.map(r => r[7][group][i]), most = Math.max(0, line ?? 0, ...v.map(x => x ?? 0)), least = Math.min(0, ...v.map(x => x ?? 0));
    if (rows.length < 2 || (!most && !least)) { chart.innerHTML = ''; return; }
    const W = Math.max(280, chart.clientWidth), wide = W > 620, H = wide ? 210 : 170, L = 36, R = wide && line != null ? 92 : 6, top = 20, low = 26;
    const step = grade ? 20 : nice((most - least) / 4), hi = grade ? 100 : Math.ceil(most / step) * step, lo = Math.floor(least / step) * step, y = n => top + (H - top - low) * (1 - (n - lo) / (hi - lo));
    const slot = (W - L - R) / rows.length, w = Math.min(34, slot * 0.62), x = n => L + slot * (n + 0.5), best = v.indexOf(Math.max(...v.filter(n => n != null)));
    const ticks = []; for (let n = lo; n <= hi + step / 100; n += step) ticks.push(n);
    const bar = (n, k) => { const y0 = y(0), y1 = y(n), r = Math.min(4, w / 2, Math.abs(y1 - y0)), d = n < 0 ? -1 : 1, a = x(k) - w / 2, b = x(k) + w / 2;
      return `M${a} ${y0}V${y1 + d * r}Q${a} ${y1} ${a + r} ${y1}H${b - r}Q${b} ${y1} ${b} ${y1 + d * r}V${y0}Z`; };
    const team = r => teamOf(T, at.lg, r[2]), under = r => (slot > 44 ? team(r)?.abbr ?? '' : slot > 24 ? String(r[0]) : '');
    chart.innerHTML = String(h`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${c[2]} in each of his ${rows.length} games in ${at.season}. The table below has the numbers.">
      ${ticks.map(n => h`<line class="grid" x1="${L}" x2="${W - R}" y1="${y(n)}" y2="${y(n)}"/><text class="ax" x="${L - 8}" y="${y(n) + 4}" text-anchor="end">${num(n, step < 1 ? 1 : 0)}</text>`)}
      ${v.map((n, k) => (n == null ? '' : h`<path class="bar" data-n="${k}" d="${bar(n, k)}"/>`))}
      ${v[best] ? h`<text class="top" x="${x(best)}" y="${y(Math.max(0, v[best])) - 6}" text-anchor="middle">${num(v[best], c[3])}</text>` : ''}
      ${line == null ? '' : h`<line class="usual" x1="${L}" x2="${W - R}" y1="${y(line)}" y2="${y(line)}"/>${R > 20 ? h`<text class="end" x="${W - R + 10}" y="${y(line) - 2}">${num(line, dec)}</text><text class="ax" x="${W - R + 10}" y="${y(line) + 13}">${count ? 'his average' : 'the season'}</text>` : ''}`}
      ${rows.map((r, k) => h`<text class="ax" x="${x(k)}" y="${H - 8}" text-anchor="middle">${under(r)}</text>`)}</svg><div class="cmp-tip" hidden></div>
      ${R > 20 || line == null ? '' : h`<p class="note">The line is ${count ? 'his average game' : 'his season'}: ${num(line, dec)}. The numbers below the bars are weeks.</p>`}`);
    const svg = chart.querySelector('svg'), tip = chart.querySelector('.cmp-tip'), bars = [...svg.querySelectorAll('.bar')];
    const show = e => {
      const r = svg.getBoundingClientRect(), k = Math.floor(((e.clientX - r.left) * W / r.width - L) / slot), g = rows[k];
      bars.forEach(b => b.classList.toggle('on', +b.dataset.n === k));
      if (!g) { tip.hidden = true; return; }
      tip.innerHTML = String(h`<b>${g[2] ? `${g[3] ? 'vs' : 'at'} ${team(g)?.name ?? 'Unknown'}` : 'Unknown opponent'}</b><small>${[g[4] ? date(g[4]) : '', weekLabel(at.lg, g[0]), result(g[5], g[6])].filter(Boolean).join(' · ')}</small><span>${cell(stat, v[k], c[3])}<small>${short(c[2])}</small></span>`);
      tip.hidden = false;
      const left = x(k) + w / 2 + 10;
      tip.style.transform = `translate(${left + tip.offsetWidth > W ? Math.max(0, x(k) - w / 2 - 10 - tip.offsetWidth) : left}px,${top}px)`;
    };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', () => { tip.hidden = true; bars.forEach(b => b.classList.remove('on')); });
  }

  // ---------- among all seasons in the files ----------
  function drawEver(rows, me) {
    const got = ever(rows, me, group, spec().cols), list = got?.list.filter(x => x.rank <= x.n / 10).slice(0, 6) ?? [], el = box('.tk-ever');
    el.innerHTML = !list.length ? '' : String(h`<h3>Since ${got.from}</h3><p class="tk-says">His best numbers of ${at.season} among all ${num(got.n)} ${LEVELS[at.lg]} seasons at ${posLabel(at.line.pos)} with enough plays, ${got.from} to ${got.to}. ${src('computed', 'Ranked')}</p>
      ${statTiles(list.map(({ c, rank, n, tied }) => ({ value: ordinal(rank), label: short(c[2]), note: h`${num(valueOf(at, c[0]), c[3])}${tied ? `, with ${tied} ${tied === 1 ? 'other' : 'others'}` : ''} · of ${num(n)}`, tip: `${group}.${c[0]}`, tipName: c[2] })))}`);
  }

  // ---------- next to players who were drafted ----------
  function drawTiers(rows, me, made, gone) {
    const round = r => { const q = T.byId.get(r.id), k = q && past.of(q); return !q ? null : k === 'none' ? 0 : k ? k.round : !q.pro.length && gone(q) ? 0 : null; };
    const got = tiers(rows, me, { group, keys: [...new Set(['grade', ...made.good, ...made.made])].filter(colOf), went: round }), el = box('.tk-tiers');
    if (!got) { el.innerHTML = ''; return; }
    const { groups, stats } = got, many = n => (Math.round(n) ? `${Math.round(n)}%` : 'none'), all = stats.length > 1 ? `Averaged over these ${stats.length} stats, his` : 'His';
    const says = groups.filter(g => g.label !== 'Not drafted').map((g, i) => `${many(g.beat)} ${g.label === 'Drafted' ? 'of the players who were drafted' : `${i ? '' : 'of the players '}from ${g.label.toLowerCase()}`}`);
    // tabindex -1: explained on hover, but forty more stops for the keyboard would be in the way
    const cells = (tip, of, text, title) => of.map((x, i) => h`<td class="tk-pc" data-tip="${tip}" tabindex="-1" title="${title(x, groups[i])}" style="background:${tint(x.beat)}">${text(x)}</td>`);
    el.innerHTML = String(h`<h3>Next to players who were drafted</h3><p class="tk-says">${all} ${at.season} season was better than the last ${LEVELS[at.lg]} season of ${says.length > 1 ? `${says.slice(0, -1).join(', ')} and ${says.at(-1)}` : says[0]}.</p>
      <div class="tbl tk-table"><table><thead><tr><th class="l">Stat</th><th>His ${at.season}</th>${groups.map(g => h`<th data-tip="tier.group">${g.label}<small>${plural(g.n, 'player')}</small></th>`)}</tr></thead><tbody>
      ${stats.length > 1 ? h`<tr class="hi"><td class="l"><b data-tip="tier.all">All ${stats.length} together</b></td><td></td>${cells('tier.all', groups, g => `${Math.round(g.beat)}%`, (g, { label }) => `${label}: better than ${many(g.beat)} of them, averaged over the stats below`)}</tr>` : ''}
      ${stats.map(s => { const c = colOf(s.key); return h`<tr><td class="l"><span data-tip="${group}.${c[0]}" data-tip-name="${c[2]}">${short(c[2])}</span></td><td data-tip="${group}.${c[0]}" data-tip-name="${c[2]}" tabindex="-1">${cell(c[0], s.mine, c[3])}</td>${cells('tier.beat', s.of, x => h`${num(x.mid, c[3])}<small>${Math.round(x.beat)}%</small>`,
        (x, { label }) => `${label}: he was better than ${many(x.beat)} of them. The middle half ran from ${num(x.low, c[3])} to ${num(x.high, c[3])}`)}</tr>`; })}</tbody></table></div>
      <p class="note tk-legend">${src('computed', 'Compared')} with everyone at ${posLabel(at.line.pos)} who has left college, in his last ${LEVELS[at.lg]} season with enough plays, ${got.from === got.to ? got.from : `${got.from} to ${got.to}`}. For ${at.season} that is ${got.min} ${colOf(got.key)[2].toLowerCase()}. The number is the middle of each group. The small one says how many of them he was better than:
        <i style="background:${tint(99)}"></i>most of them, <i style="background:${tint(1)}"></i>few of them. The typical player of a group would be at 50%.</p>`);
  }

  // ---------- players like him ----------
  async function findLike(my) {
    const el = box('.tk-like'), near = box('.tk-tiers'), made = profile(group, at.line.pos), nfl = at.lg === 'nfl', v = at.line.s[group];
    el.innerHTML = near.innerHTML = box('.tk-ever').innerHTML = ''; like = null; shown = FIRST;
    if (!made || !v || at.line.only) return;
    el.innerHTML = String(h`<h3>Players like him</h3><p class="muted">Going through every season…</p>`);
    const all = T.meta.seasons.filter(s => s.lg === at.lg).map(s => ({ lg: s.lg, season: s.season })), [rows, ...others] = await Promise.all([group, ...made.also].map(g => leaders(T, g, all, at.line.pos)));
    if (my !== run) return;
    const key = r => `${r.lg}${r.season}.${r.id}`, more = others.map(list => new Map(list.map(r => [key(r), r.v])));
    for (const r of rows) r.x = Object.fromEntries(made.also.map((g, i) => [g, more[i].get(key(r))]));
    const me = rows.find(r => r.id === p.id && r.season === at.season);
    if (me) drawEver(rows, me);
    const need = me && sample(rows.filter(r => r.season === at.season), group);
    if (!me || me.v[need.key] < need.min) {
      el.innerHTML = String(h`<h3>Players like him</h3><p class="muted">He has too few plays in ${at.season} for a fair comparison. It takes ${need ? `${need.min} ${colOf(need.key)[2].toLowerCase()}` : 'more'}.${list.length > 1 ? ' Choose another season above.' : ''}</p>`);
      return;
    }
    // Who was already there in the first season of the files has earlier seasons nobody can count, so for him only the fourth and later ones say something
    const begin = Math.min(...all.map(s => s.season)), nth = (q, years, season) => { const n = years.indexOf(season) + 1; return years[0] === begin && n < 4 && !(nfl && q.draft === begin) ? null : n; };
    const newest = Math.max(...T.meta.seasons.filter(s => s.lg !== 'nfl').map(s => s.season)), of = r => T.byId.get(r.id);
    const gone = q => q.pro.length > 0 || (Math.max(...q.fbs, ...q.fcs) < newest && !T.prospectOf.has(q.id));      // a prospect who missed this season hasn't left yet
    const extra = r => {
      const q = of(r), years = nfl ? q.pro : [...new Set([...q.fbs, ...q.fcs])].sort((a, b) => a - b), body = nfl ? past?.person(q) : null;      // sizes are only known for players who reached the NFL, so in college they would favor those
      return { stage: nth(q, years, r.season), tier: nfl ? null : confOf(teamOf(T, r.lg, r.team), r.season)?.[2], height: body?.height, weight: body?.height ? body.weight : null };
    };
    // College: only players who have left, so there is something to say about what became of them
    const got = alike(rows, me, { group, extra, fits: r => { const q = of(r); return !!q && (nfl || gone(q)); } });
    if (!nfl && past) drawTiers(rows, me, made, gone);
    if (!got.length) { el.innerHTML = ''; return; }
    const byKey = new Map(rows.map(r => [key(r), r]));
    like = { me, list: got.slice(0, CLOSEST), all: got, show: made.show.map(colOf), nfl, next: r => byKey.get(`${r.lg}${r.season + 1}.${r.id}`) ?? null };
    drawLike();
  }
  function drawLike() {
    const { me, list: near, show, nfl, next } = like, first = show[0], el = box('.tk-like'), today = Math.max(...T.meta.seasons.filter(s => s.lg === at.lg).map(s => s.season));
    const pickOf = q => past?.of(q), became = q => { const k = pickOf(q); return k === 'none' ? 'Undrafted' : k ? h`${k.no ? `No. ${k.no}` : 'Supplemental'}<small>${k.year}, round ${k.round}</small>` : q.pro.length ? 'In the NFL' : h`<span class="nil">Not in the NFL</span>`; };
    const row = (r, match) => { const q = T.byId.get(r.id), t = teamOf(T, r.lg, r.team), later = nfl && next(r), him = r === me;
      return h`<tr class="${him ? 'hi' : ''}"><td class="l"><a class="tk-who" href="#history/${q.id}">${mark(T, r.lg, r.team, 28)}<span><b>${q.name}</b><small>${r.season} · ${t?.name ?? ''}</small></span></a></td><td>${him ? '' : h`<b>${Math.round(match)}</b>`}</td>
        ${show.map(c => h`<td>${cell(c[0], r.v[c[0]], c[3])}</td>`)}
        ${nfl ? h`<td>${later ? cell(first[0], later.v[first[0]], first[3]) : r.season === today ? h`<span class="nil">Not played yet</span>` : h`<span class="nil">None</span>`}</td>` : him ? h`<td></td><td></td>` : h`<td>${became(q)}</td><td>${q.pro.length ? h`${cell('grade', q.grade, 1)}<small>${plural(q.pro.length, 'season')}</small>` : h`<span class="nil">${dash}</span>`}</td>`}
        <td>${him ? '' : h`<a class="btn small ghost" href="#compare/${me.id}.${me.lg}${me.season},${r.id}.${r.lg}${r.season}" aria-label="Compare him with ${q.name}, ${r.season}">Compare</a>`}</td></tr>`; };
    let says = '';
    if (nfl) {
      const after = near.map(x => [x.row.v[first[0]], next(x.row)?.v[first[0]]]).filter(([a, b]) => a != null && b != null), d = after.length && mean(after.map(([a, b]) => b - a));
      if (after.length >= 8) says = `Of the ${near.length} closest, ${after.length} played the season after. Their grade then was ${Math.abs(d) < 0.05 ? 'the same on average' : `${num(Math.abs(d), 1)} ${d < 0 ? 'lower' : 'higher'} on average`}.`;
    } else if (past) {
      const picks = near.map(x => pickOf(T.byId.get(x.row.id))).filter(k => k && k !== 'none'), no = picks.map(k => k.no).filter(Boolean).sort((a, b) => a - b), one = picks.filter(k => k.round === 1).length;
      const usual = like.all.filter(x => { const k = pickOf(T.byId.get(x.row.id)); return k && k !== 'none'; }).length / like.all.length;
      says = `Of the ${near.length} closest, ${picks.length || 'none'} ${picks.length === 1 ? 'was' : 'were'} drafted${one ? `, ${one} in round 1` : ''}.${no.length > 2 ? ` The middle pick was No. ${no[Math.floor((no.length - 1) / 2)]}.` : ''} Of all ${num(like.all.length)} ${LEVELS[at.lg]} players at ${posLabel(at.line.pos)} with enough plays, ${usual ? `${num(usual * 100, usual < 0.095 ? 1 : 0)}%` : 'none'} were.`;
    }
    el.innerHTML = String(h`<h3>Players like him</h3><p class="tk-says">${says}</p><div class="tbl tk-table"><table><thead><tr><th class="l">${nfl ? 'NFL' : LEVELS[at.lg]} seasons like his ${at.season}</th><th data-tip="like.match">Match</th>${show.map(c => h`<th data-tip="${group}.${c[0]}" data-tip-name="${c[2]}">${c[1]}</th>`)}
        ${nfl ? h`<th data-tip="like.after">Year after</th>` : h`<th data-tip="draft slot">Drafted</th><th data-tip="past.latest">Latest NFL grade</th>`}<th><span class="sr">Compare</span></th></tr></thead>
      <tbody>${row(me)}${near.slice(0, shown).map(x => row(x.row, x.match))}</tbody></table>${near.length > shown ? h`<button type="button" class="btn small ghost tk-more" data-like>Show ${near.length - shown} more</button>` : ''}</div>
      <p class="note">${src('computed', 'Match')} from PFF's grades, rates and role stats for ${posLabel(at.line.pos)}, each against the average of its own season, plus his career season and ${nfl ? 'size' : 'conference'}. ${nfl ? 'Every NFL season in your files.' : `Every ${LEVELS[at.lg]} season in your files, by players who have left college.`}</p>`);
  }

  // Looking for players like him reads a dozen files, so it waits until the section comes into view
  function wait(my) {
    sees?.disconnect();
    const el = box('.tk-like');
    box('.tk-tiers').innerHTML = box('.tk-ever').innerHTML = '';
    el.innerHTML = '<div class="tk-hold"></div>';
    if (!('IntersectionObserver' in window)) { findLike(my).catch(console.error); return; }
    sees = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { sees.disconnect(); if (my === run) findLike(my).catch(e => { console.error(e); el.innerHTML = ''; }); } }, { rootMargin: '300px 0px' });
    sees.observe(el);
  }

  const draw = () => { const my = ++run; drawRanks(my).catch(console.error); drawGames(); drawSplit(); wait(my); };
  year.addEventListener('change', () => { at = list[+year.value]; draw(); });
  stats.addEventListener('change', () => { stat = stats.value; drawChart(); });
  const off = on(host, 'click', '[data-like]', () => { const from = shown; shown += MORE; drawLike(); host.querySelectorAll('.tk-like tbody tr')[from + 1]?.querySelector('a').focus({ preventScroll: true }); });
  let w = 0;
  resize = new ResizeObserver(() => { if (chart.clientWidth && Math.abs(chart.clientWidth - w) > 2) { w = chart.clientWidth; if (group && !chart.hidden) drawChart(); } });
  resize.observe(chart);
  return {
    group(g) { group = g; stat = ''; if (at) draw(); },
    season(s) { const i = list.indexOf(s); if (i < 0) return; year.value = String(i); at = s; draw(); box('.tk-up').scrollIntoView({ block: 'start', behavior: 'smooth' }); },
    stop() { run++; sees?.disconnect(); resize.disconnect(); off(); },
  };
}
