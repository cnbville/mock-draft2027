// One team's season (#roster/fbs2026.194): how good each unit was, its players by position, and its games. The logic is ../team-season.js.
import { h, on, raw } from '../ui/dom.js';
import { seg, empty, src, facts } from '../ui/parts.js';
import { date, num, ordinal, plural, dash } from '../ui/fmt.js';
import { roomColors, teamArt } from '../ui/art.js';
import { loadTracker, posLabel, confLabel, mainGroup, nthTest, weekLabel, result, LEVELS } from '../tracker.js';
import { loadDrafts } from '../past-drafts.js';
import { place, address, teamYears, teamSeason, before, after, PARTS } from '../team-season.js';
import { mark, cell, teamOf, teamLink } from '../ui/tracker-parts.js';
import { cmpBtn, initCompareBar } from '../ui/compare-bar.js';
import { rosterFile, fileName } from '../export.js';
import { exportBtn, save } from '../ui/export.js';
import { noData, openTeam } from './players.js';

export const UNIT_NAMES = { pass: 'Passing', rush: 'Running', rec: 'Receiving', pb: 'Pass blocking', rb: 'Run blocking', rd: 'Run defense', pr: 'Pass rush', cov: 'Coverage', tk: 'Tackling', st: 'Special teams' };
// The columns of each part of the depth chart, next to snaps and grade
const FRONT = ['rd_grade', 'pr_grade', 'prs', 'sk', 'win_pct', 'stop', 'mt_pct'], BACK = ['rd_grade', 'cov_grade', 'tgt', 'rec', 'yds', 'int', 'pbu', 'rtg'];
const COLS = { QB: ['cmp_pct', 'yds', 'td', 'int', 'ypa', 'btt_pct', 'twp_pct', 'p2s'], HB: ['att', 'yds', 'ypa', 'td', 'yaco_att', 'mtf', 'fum'], WR: ['tgt', 'rec', 'yds', 'td', 'yprr', 'adot', 'drop_pct'], TE: ['tgt', 'rec', 'yds', 'td', 'yprr', 'adot', 'drop_pct'],
  T: ['pb_grade', 'rb_grade', 'pb_snaps', 'prs', 'sk', 'pbe', 'pen'], ED: FRONT, DI: FRONT, LB: ['rd_grade', 'cov_grade', 'pr_grade', 'solo', 'stop', 'prs', 'mt_pct'], CB: BACK, S: BACK };
const KICKS = { K: ['fgm', 'fga', 'fg_pct', 'm50', 'a50'], P: ['att', 'avg', 'net', 'hang'], LS: ['pc', 'solo', 'ast'] };
const short = name => name.replace(/ \(.*\)$/, '');
let side = 'all';

export function view(el, D, arg) {
  let live = true;
  const offs = [];
  el.innerHTML = String(h`<div class="page below-top"><p class="muted">Loading the team…</p></div>`);
  (async () => {
    const [T, past] = await Promise.all([loadTracker(), loadDrafts()]);
    if (!live) return;
    if (!T) { el.innerHTML = String(noData()); return; }
    const at = place(arg), t = at && teamOf(T, at.lg, at.team), data = t && T.meta.seasons.some(s => s.lg === at.lg && s.season === at.season) ? await teamSeason(T, at) : null;
    if (!live) return;
    if (!data?.players.length) {
      el.innerHTML = String(h`<div class="page below-top">${empty({ title: 'Nothing about this team', text: 'It has no players in your PFF files that season.', action: '<a class="btn small" href="#players">Search players</a>' })}</div>`);
      return;
    }
    draw(el, D, T, past, at, t, data, offs);
  })().catch(e => {
    console.error(e);
    if (live) el.innerHTML = String(h`<div class="page below-top">${empty({ title: 'The team could not be read', text: `${e.message}. Open the tracker again to rebuild it.` })}</div>`);
  });
  return () => { live = false; offs.forEach(f => f()); };
}

function draw(el, D, T, past, at, t, data, offs) {
  const { lg, season, team } = at, nfl = lg === 'nfl', kind = nfl ? 'nfl' : 'ncaa', years = teamYears(T, kind, team), r = data.record, abbr = nfl ? Object.keys(D.teams.teams).find(a => teamArt(a).nick === t.nick) : '';
  document.title = `${t.name} ${season} · Players`;
  roomColors(el, t.c1, t.c2);
  const sure = [1, 2, 3].map(n => nthTest(T.meta.seasons, String(n))), nth = p => { const n = sure.findIndex(f => f(p, lg, season)) + 1; return n ? `${ordinal(n)} season` : ''; };
  const name = (l, f) => (l === 'nfl' ? teamOf(T, l, f)?.nick : teamOf(T, l, f)?.name) ?? 'another team', board = p => D.byId.get(T.prospectOf.get(p.id));
  // Where he came from, and where he went. Plain text, for the screen and the Excel file
  const from = p => { const [what, l, f] = before(p, lg, season, team); return what === 'team' ? `from ${name(l, f)}` : what === 'back' ? `first season since ${l}` : ''; };
  const to = p => {
    const [what, a, b, c] = after(T, p, lg, season, team, past?.of(p));
    if (what === 'draft') return a.no ? `Drafted No. ${a.no}, ${teamArt(a.team).nick}` : `Supplemental draft, ${teamArt(a.team).nick}`;
    if (what === 'undrafted') return `Undrafted, ${name('nfl', a)}`;
    if (what === 'team') return nfl ? `To the ${name(a, b)}` : `To ${name(a, b)}`;
    if (what === 'later') return `Back in ${a}${c === team ? '' : `, ${name(b, c)}`}`;
    if (what === 'same') return 'Stayed';
    // The newest college season, or a player who missed it: what is known about the 2027 draft
    const says = !nfl && T.meta.decisions?.[p.id]?.[0], him = !nfl && board(p), known = says === 'out' ? ['Plays on in college'] : [says === 'in' ? 'Enters the draft' : '', him?.board_rank ? `No. ${him.board_rank} on the board` : ''].filter(Boolean);
    if (what === 'out') return nfl ? 'Last NFL season' : known.length ? ['No snap since', ...known].join(', ') : 'Last season';
    return known.join(', ');
  };
  for (const p of data.players) Object.assign(p, { who: T.byId.get(p.id), nth: '', from: '', to: '' });
  data.players = data.players.filter(p => p.who);
  for (const p of data.players) Object.assign(p, { nth: nth(p.who), from: p.also ? '' : from(p.who), to: p.also ? `To the ${name(lg, p.also)} during the season` : to(p.who) });
  const known = data.players.some(p => p.to), won = `${r.won}-${r.lost}${r.tied ? `-${r.tied}` : ''}`, played = r.won + r.lost + r.tied;

  el.innerHTML = String(h`<div class="page below-top ro">
    <div class="ro-head">${mark(T, lg, team, 104)}<div class="screen-head"><p class="label">Player tracker</p><h1 class="screen-title">${t.name}</h1>
      ${facts([['Season', season], LEVELS[lg] === 'NFL' ? data.conf?.[1] ?? '' : [LEVELS[lg], confLabel(data.conf?.[1]) || 'No conference'], played ? ['Record', h`<span data-tip="team.record">${won}${r.post ? h`, playoffs ${r.post[0]}-${r.post[1]}` : ''}</span>`] : '', plural(data.players.length, 'player')].filter(Boolean))}</div></div>
    <div class="ro-tools"><select class="select" id="roYear" aria-label="Season">${years.map(y => h`<option value="${address({ ...y, team })}" ${y.lg === lg && y.season === season ? raw('selected') : ''}>${y.season}${years.some(x => x.lg !== y.lg) ? ` · ${LEVELS[y.lg]}` : ''}</option>`)}</select>
      <div data-side></div><span class="ro-gap"></span>${abbr ? h`<a class="btn small ghost" href="#team/${abbr}">Draft needs and picks</a>` : ''}<a class="btn small ghost" href="#players" data-all>${nfl ? 'All its players' : 'Everybody who played here'}</a>${exportBtn()}</div>
    <section class="ro-units"></section><section class="ro-players"></section><section class="ro-games"></section></div>`);
  const box = c => el.querySelector(c);

  // ---------- how good each unit was ----------
  const bars = data.units.map(u => h`<div class="tk-pct"><span data-tip="unit.${u.key}">${UNIT_NAMES[u.key]}</span><b>${num(u.value, 1)}</b><i role="img" aria-label="${ordinal(u.n)} of ${u.of} teams"><s style="width:${Math.max(1, 100 * (u.of - u.n + 1) / u.of)}%"></s></i><em data-tip="unit.place">${ordinal(u.n)}</em></div>`);
  if (bars.length) box('.ro-units').innerHTML = String(h`<h3>How good each unit was</h3><div class="tk-pcts" style="--rows:${Math.ceil(bars.length / 2)}">${bars}</div>
    <p class="note">${src('computed', 'The average PFF grade')} of the players, each counted by how much he played, and its place among ${data.units[0].of} ${LEVELS[lg]} teams. The opponents are not taken into account.</p>`);

  // ---------- the players ----------
  const open = new Set(), most = { off: 0, def: 0 };
  for (const p of data.players) for (const s of ['off', 'def']) most[s] = Math.max(most[s], p.by[s]?.snaps ?? 0);
  const start = p => { const s = p.side === 'def' ? 'def' : 'off'; return !most[s] || !['off', 'def'].includes(p.side) || p.snaps >= most[s] / 10; };
  const parts = PARTS.map(([title, pos, s]) => ({ title, pos, side: s, list: data.players.filter(p => pos.includes(p.pos)).sort((a, b) => (s === 'st' ? pos.indexOf(a.pos) - pos.indexOf(b.pos) : 0) || b.snaps - a.snaps || (b.by.kick?.fga ?? b.by.punt?.att ?? 0) - (a.by.kick?.fga ?? a.by.punt?.att ?? 0)) })).filter(x => x.list.length);
  const drawPlayers = () => {
    box('.ro-players').innerHTML = String(h`<h3>Players</h3>${parts.map((x, n) => [x, n]).filter(([x]) => side === 'all' || x.side === side).map(([x, n]) => {
      const st = x.side === 'st', group = mainGroup(x.pos[0]), spec = T.meta.groups[group], cols = st ? [] : COLS[x.pos[0]].map(k => spec.cols.find(c => c[0] === k)).filter(Boolean), few = x.list.filter(p => !start(p)), list = open.has(n) || few.length === x.list.length ? x.list : x.list.filter(start);
      return h`<div class="ro-part"><h4>${x.title}</h4><div class="tbl tk-table"><table><thead><tr><th class="l">Player</th><th data-tip="g">G</th>${st ? h`<th data-tip="team.grade">Grade</th><th class="l">What he did</th>` : h`<th data-tip="${x.side}.snaps">Snaps</th><th data-tip="${x.side}.grade">Grade</th>${cols.map(c => h`<th data-tip="${group}.${c[0]}" data-tip-name="${c[2]}">${c[1]}</th>`)}`}${known ? h`<th class="l" data-tip="team.next">${nfl || season < Math.max(...T.meta.seasons.filter(s => s.lg !== 'nfl').map(s => s.season)) ? 'The year after' : '2027 draft'}</th>` : ''}</tr></thead>
        <tbody>${list.map(p => {
          const v = p.by[group] ?? {}, small = [x.pos.length > 1 ? posLabel(p.pos) : '', p.nth, p.from].filter(Boolean).join(' · '), did = st ? KICKS[p.pos].map(k => T.meta.groups[mainGroup(p.pos)].cols.find(c => c[0] === k)).filter(c => c && p.by[mainGroup(p.pos)]?.[c[0]] != null) : [];
          return h`<tr><td class="l"><div class="tk-pick"><a class="tk-who" href="#history/${p.id}"><span><b>${p.who.name}</b><small>${small || ' '}</small></span></a>${cmpBtn(p.id, p.who.name, { small: true, s: `${lg}${season}` })}</div></td><td>${p.g}</td>
            ${st ? h`<td>${cell('grade', p.grade, 1)}</td><td class="l"><span class="tk-mini">${did.map(c => h`<span data-tip="${mainGroup(p.pos)}.${c[0]}" data-tip-name="${c[2]}"><small>${c[1]}</small>${cell(c[0], p.by[mainGroup(p.pos)][c[0]], c[3])}</span>`)}</span></td>`
              : h`<td>${num(p.by[x.side]?.snaps ?? p.snaps)}</td><td>${cell('grade', p.by[x.side]?.grade ?? p.grade, 1)}</td>${cols.map(c => h`<td>${cell(c[0], v[c[0]], c[3])}</td>`)}`}
            ${known ? h`<td class="l ro-next">${p.to === 'Stayed' ? h`<span class="nil">Stayed</span>` : p.to || h`<span class="nil">${dash}</span>`}</td>` : ''}</tr>`;
        })}</tbody></table></div>${few.length && few.length < x.list.length ? h`<button type="button" class="btn small ghost ro-few" data-few="${n}" aria-expanded="${String(open.has(n))}">${open.has(n) ? 'Hide those with few snaps' : `${few.length} more with few snaps`}</button>` : ''}</div>`;
    })}<p class="note">${src('published', 'PFF')} · By position and snaps. The grade is PFF's for all his work on that side of the ball. ${data.players.some(p => p.also) ? 'Who changed teams during the season has his numbers for all of them.' : ''}</p>`);
  };

  // ---------- the games ----------
  const best = l => (l ? h`<a href="#history/${l.id}">${T.byId.get(l.id)?.name ?? 'Unknown'}</a> ${cell('grade', l.grade, 1)}` : h`<span class="nil">${dash}</span>`);
  if (data.games.length) box('.ro-games').innerHTML = String(h`<h3>Games</h3><div class="tbl tk-table"><table><thead><tr><th class="l">Opponent</th><th class="l">Date</th><th class="l">Week</th><th class="l">Result</th><th class="l" data-tip="team.best">Best on offense</th><th class="l" data-tip="team.best">Best on defense</th></tr></thead>
      <tbody>${data.games.map(g => h`<tr><td class="l">${g.opp ? teamLink(T, lg, season, g.opp, h`${mark(T, lg, g.opp, 28)}<b>${g.home ? 'vs' : 'at'} ${teamOf(T, lg, g.opp)?.name ?? 'Unknown'}</b>`) : 'Unknown'}</td><td class="l">${g.day ? date(g.day) : ''}</td><td class="l">${weekLabel(lg, g.w)}</td><td class="l">${result(g.us, g.them)}</td><td class="l">${best(g.best.off)}</td><td class="l">${best(g.best.def)}</td></tr>`)}</tbody></table></div>
      <p class="note">${src('published', 'PFF')} · The best grade of a player with at least 20 snaps in that game.</p>`);

  const sides = [{ value: 'all', label: 'Everybody' }, { value: 'off', label: 'Offense' }, { value: 'def', label: 'Defense' }, { value: 'st', label: 'Kickers' }];
  box('[data-side]').append(seg(sides, side, v => { side = v; drawPlayers(); }, 'Which players'));
  box('#roYear').addEventListener('change', e => { location.hash = `#roster/${e.target.value}`; });
  offs.push(on(el, 'click', '[data-few]', (e, b) => { const n = +b.dataset.few; if (open.has(n)) open.delete(n); else open.add(n); drawPlayers(); box(`[data-few="${n}"]`)?.focus({ preventScroll: true }); }),
    on(el, 'click', '[data-all]', () => openTeam(t.name, nfl ? 'nfl' : 'college')),
    on(el, 'click', '[data-export]', () => save(fileName(t.name, season), rosterFile(T, { ...data, at, name: t.name, parts, won: `${won}${r.post ? `, playoffs ${r.post[0]}-${r.post[1]}` : ''}` }, UNIT_NAMES), `${t.name} ${season}`)));
  initCompareBar(T);
  drawPlayers();
}
