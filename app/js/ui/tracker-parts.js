// Shared pieces for the tracker screens: team marks, grade colours, stat cells.
import { h } from './dom.js';
import { logo, schoolLogo, schoolArt, teamArt, monogram, lightPair } from './art.js';
import { num, dash } from './fmt.js';
import { LEVELS, posLabel, sayOf, lowGood } from '../tracker.js';
import { isCount, unmarked } from '../compare.js';
import { address, levelOf } from '../team-season.js';

const isGrade = k => k === 'grade' || k.endsWith('_grade');
const band = v => (v >= 80 ? 'g-hi' : v >= 70 ? 'g-ok' : v >= 60 ? '' : 'g-lo');
export const cell = (key, v, dec) => (v == null ? h`<span class="nil">${dash}</span>` : isGrade(key) ? h`<b class="${band(v)}">${num(v, dec)}</b>` : num(v, dec));

// The color of a percentile: blue above the middle, orange below it, stronger towards both ends
export const tint = n => `rgba(${n >= 50 ? '51,140,237' : '226,130,52'},${(Math.abs(n - 50) / 50 * 0.6).toFixed(2)})`;

// A change from one season to the next, with both numbers under it. Counting stats come per game. mark: green when it got better, red when worse,
// and neither for stats that only show a role
export function changeCell(group, c, was, now, mark = false) {
  if (was == null && now == null) return h`<span class="nil">${dash}</span>`;
  const dec = isCount(c) ? 1 : c[3], say = v => (v == null ? dash : num(v, dec)), d = was == null || now == null ? null : Number((now - was).toFixed(dec)), good = mark && d && !unmarked(group, c) ? (d > 0) !== lowGood(group, c[0]) : null;
  return h`<span class="tk-chg ${good == null ? '' : good ? 'up' : 'down'}">${d == null ? h`<span class="nil">${dash}</span>` : `${d > 0 ? '+' : d < 0 ? '−' : ''}${num(Math.abs(d), dec)}`}<small>${say(was)} to ${say(now)}</small></span>`;
}

let nflByNick = null;
export function initTracker(D) {
  nflByNick = new Map(Object.keys(D.teams.teams ?? {}).map(a => [teamArt(a).nick, a]));
}
export const teamOf = (T, lg, f) => T.meta.teams[lg === 'nfl' ? 'nfl' : 'ncaa'][f];
export function mark(T, lg, f, size = 30) {
  const t = teamOf(T, lg, f);
  if (lg === 'nfl' && nflByNick?.has(t?.nick)) return logo(nflByNick.get(t.nick), size);
  if (schoolArt(t?.name).logo) return schoolLogo(t.name, size);
  const [a, b] = lightPair(t?.c1, t?.c2);
  return h`<span class="logo school" style="--s:${size}px;--lc1:${a};--lc2:${b}" role="img" aria-label="${t?.name ?? 'Unknown team'}"><span class="mono" aria-hidden="true">${monogram(t?.name)}</span></span>`;
}
// A link to that team's season. An all-star team has none, and neither has a team without players in the files
export function teamLink(T, lg, season, f, inner) {
  const at = teamOf(T, lg, f) && !teamOf(T, lg, f).star && levelOf(T, lg, season, f);
  return at ? h`<a class="tk-team" href="#roster/${address({ lg: at, season, team: f })}">${inner}</a>` : inner;
}
// The newest place he played: NFL team if he has one, else his school
export const homeOf = p => (p.pro.length ? { lg: 'nfl', f: p.nfl } : { lg: 'fbs', f: p.team });
export const levelText = p => [p.fbs.length && LEVELS.fbs, p.fcs.length && LEVELS.fcs, p.pro.length && LEVELS.nfl].filter(Boolean).join(', ');
export const span = p => (p.first === p.last ? `${p.first}` : `${p.first}-${p.last}`);
export const head = p => h`${posLabel(p.pos)}${p.schools.length ? ` · ${p.schools.join(', ')}` : ''}${p.nflName ? ` · ${p.nflName}` : ''}`;
// What he did in a game, in small columns. at(key): the value of a stat; without: a stat that stands elsewhere already
export function didLine(T, group, pos, at, without = '') {
  const spec = T.meta.groups[group], keys = (sayOf(group, pos) ?? spec.game).filter(k => k !== without && spec.game.includes(k) && at(k) != null);
  return h`<span class="tk-mini">${keys.map(k => spec.cols.find(c => c[0] === k)).map(c => h`<span data-tip="${group}.${c[0]}" data-tip-name="${c[2]}"><small>${c[1]}</small>${cell(c[0], at(c[0]), c[3])}</span>`)}</span>`;
}
