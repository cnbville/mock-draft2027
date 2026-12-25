// The college games still to come, with the 2027 class on both sides (#watch, Home, the player page).
//
// The schedule comes live from cfbfastR (free, no key), so the next playoff round shows up once it is set. Without a
// connection: the last one this computer fetched, or the one built in (data/college_games.json, made with this same
// code by pipeline/college_games.py). That file also says who sits out his bowl game (data/bowl-out-2026.csv) and when
// the all-star games are.
//
//   parseSchedule(text)      the schedule file -> games: { at (UTC), tbd (time not set), home, away, name, round, where, neutral, done }
//   toCome(games, now)       the ones not over, by kick-off. In the season only the next eight days
//   field(D)                 { games: [{...game, sides: [{school, players}], best, top, n}], later, stars }, players in board order.
//                            later: playoff games whose teams are not known yet
//   sitsOut(D, p)            { out: true | false (in doubt), note, source, date } or null
//   nextGame(D, p)           his team's next game, or null
//   refreshCollege(D)        fetches the schedule, again after some hours; 'md:college' is sent when it is there
import { splitCsv } from './standings.js';

export const COLLEGE_URL = season => `https://raw.githubusercontent.com/sportsdataverse/cfbfastR-data/main/schedules/csv/cfb_schedules_${season}.csv`;
const CACHE_KEY = 'mockdraft2027.college.v1';
const LASTS = 4.5 * 36e5;      // a game is over after this long, whatever the file says
const WEEK = 8 * 864e5, STALE = 6 * 36e5;      // the Mac app can stay open for days: after six hours the schedule is read again
export const TOP = 100;        // "top 100" of the board

export function parseSchedule(text) {
  const lines = text.split(/\r?\n/), head = splitCsv(lines[0]);
  const need = ['season_type', 'start_date', 'start_time_tbd', 'completed', 'neutral_site', 'venue', 'home_team', 'away_team', 'notes'];
  const c = Object.fromEntries(need.map(k => [k, head.indexOf(k)])), missing = need.filter(k => c[k] < 0);
  if (missing.length) throw new Error(`the schedule has no ${missing.join(', ')} column`);
  const out = [];
  for (const line of lines.slice(1)) {
    if (!line) continue;
    const r = splitCsv(line), v = k => (r[c[k]] === 'NA' || r[c[k]] == null ? '' : r[c[k]].trim()), at = Date.parse(v('start_date'));
    if (!Number.isFinite(at)) continue;
    // "College Football Playoff Quarterfinal at the Rose Bowl Presented by Prudential"
    const m = /^College Football Playoff (?:(.+?) (?:at|in) the )?(.+)$/.exec(v('notes')), name = (m ? m[2] : v('notes')).replace(/ presented by .*$/i, '');
    out.push({ at: new Date(at).toISOString().slice(0, 16) + 'Z', tbd: v('start_time_tbd') === 'TRUE', home: v('home_team'), away: v('away_team'), name,
      round: m ? `Playoff ${(m[1] ?? '').toLowerCase()}`.trim() : '', bowl: v('season_type') === 'postseason', where: v('venue'), neutral: v('neutral_site') === 'TRUE', done: v('completed') === 'TRUE' });
  }
  return out;
}

export function toCome(games, now = Date.now()) {
  const next = games.filter(g => !g.done && Date.parse(g.at) + LASTS > now).sort((a, b) => a.at.localeCompare(b.at) || a.home.localeCompare(b.home));
  return next.filter(g => g.bowl || Date.parse(g.at) < Date.parse(next[0].at) + WEEK);
}
export const isOn = (g, now = Date.now()) => !g.tbd && !g.done && Date.parse(g.at) <= now;

const bySchool = new WeakMap();      // the class by school, once per loaded class
function classOf(D) {
  if (!bySchool.has(D.prospects)) {
    const m = new Map();
    for (const p of D.prospects) { if (!m.has(p.school)) m.set(p.school, []); m.get(p.school).push(p); }
    for (const list of m.values()) list.sort((a, b) => a.board_rank - b.board_rank);
    bySchool.set(D.prospects, m);
  }
  return bySchool.get(D.prospects);
}

export function sitsOut(D, p) {
  const x = D.college_games?.out?.[p.id];
  return x ? { out: x[0] === 'out', note: x[1], source: x[2], date: x[3] } : null;
}

export function field(D, now = Date.now()) {
  const C = classOf(D), games = toCome(D.college_games?.games ?? [], now).map(g => {
    const sides = [g.away, g.home].map(school => ({ school, players: C.get(school) ?? [] })), all = sides.flatMap(s => s.players), play = all.filter(p => !sitsOut(D, p)?.out);
    return { ...g, sides, n: all.length, top: play.filter(p => p.board_rank <= TOP).length, best: play.sort((a, b) => a.board_rank - b.board_rank) };
  }).filter(g => g.n);
  const stars = (D.college_games?.stars ?? []).filter(s => Date.parse(s.at ?? `${s.day}T23:59Z`) + LASTS > now)
    .map(s => ({ ...s, players: D.prospects.filter(p => p.invite === s.game).sort((a, b) => a.board_rank - b.board_rank) })).filter(s => s.players.length);
  const known = (D.college_games?.games ?? []).filter(g => /^Playoff/.test(g.round)).map(g => Date.parse(g.at));
  const later = (D.college_games?.later ?? []).filter(x => Date.parse(x.at) + LASTS > now && !known.some(t => Math.abs(t - Date.parse(x.at)) < 12 * 36e5));
  return { games, later, stars };
}

export function nextGame(D, p, now = Date.now()) {
  const g = toCome((D.college_games?.games ?? []).filter(x => x.home === p.school || x.away === p.school), now)[0];
  return g ? { ...g, against: g.home === p.school ? g.away : g.home } : null;
}

// ---------- live ----------
let asked = null, askedAt = 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function useCached(D) {
  if (!D.college_games) return;
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (c?.season === D.college_games.season && c.fetchedAt > D.college_games.built) Object.assign(D.college_games, { games: c.games, fetchedAt: c.fetchedAt });
  } catch (e) { /* private window or an old shape: the built-in schedule stands */ }
}
export function refreshCollege(D, { timeout = 8000 } = {}) {
  const S = D.college_games;
  if (!S) return Promise.resolve(false);
  if (Date.now() - askedAt > STALE) { asked = null; askedAt = Date.now(); }
  return asked ??= (async () => {
    const ctl = new AbortController(), id = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(COLLEGE_URL(S.season), { signal: ctl.signal, cache: 'no-cache' });
      if (!r.ok) throw new Error(`cfbfastR answered ${r.status}`);
      const all = parseSchedule(await r.text());
      if (all.length < 0.95 * (S.rows ?? 0)) throw new Error(`the schedule came with ${all.length} games, not ${S.rows}`);      // cut off on the way
      const C = classOf(D), games = toCome(all).filter(g => C.has(g.home) || C.has(g.away)), fetchedAt = new Date().toISOString(), news = !same(games, toCome(S.games));
      Object.assign(S, { games, fetchedAt, live: true });
      try { localStorage.setItem(CACHE_KEY, JSON.stringify({ season: S.season, fetchedAt, games })); } catch (e) { /* storage blocked: live only */ }
      document.dispatchEvent(new CustomEvent('md:college', { detail: { news } }));
      return news;
    } catch (e) { asked = null; return false; } finally { clearTimeout(id); }
  })();
}
