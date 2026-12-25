// The small game card of Home's shelf, and the words for games that Home, #watch and the player page share.
import { h, raw } from './dom.js';
import { pill } from './parts.js';
import { schoolLogo, schoolStyle } from './art.js';
import { localDay, weekday, date, clock, plural, GAME, dash } from './fmt.js';
import { isOn, nextGame, sitsOut, TOP } from '../college-games.js';

export const dayOf = g => (g.at ? localDay(g.at) : g.day);
export const timeOf = g => (g.tbd || !g.at ? 'Time not set' : clock(g.at));
export const gameName = g => (g.game ? GAME[g.game] : g.name || `${g.away} at ${g.home}`);
export const roundPill = g => h`${isOn(g) ? pill('On now', 'live') : ''}${g.round ? pill(g.round, 'gold') : ''}`;
export const topText = g => (g.top ? `${g.top} of the top ${TOP} play` : 'No top 100 player');
const NOTES = { 'Skips it to prepare for the draft': 'Opted out', 'Sits out to rest': 'Out', 'Entered the draft, not expected to play': 'Opted out' };
// x: sitsOut(D, p). The whole reason stands in the title
const reason = x => (x ? `${x.note}. ${x.source}, ${date(x.date)}` : '');
export const outTag = (x, title = reason(x)) => (!x ? '' : h`<span class="gm-out ${x.out ? '' : 'maybe'}" title="${title}">${x.out ? NOTES[x.note] ?? 'Out, hurt' : 'In doubt'}</span>`);

// For the facts under a name: his school's next game, and whether he sits it out
export function nextFact(D, p) {
  const g = p && nextGame(D, p), x = p && sitsOut(D, p), why = reason(x);
  return g ? ['Next game', h`<a class="u" href="#watch/${encodeURIComponent(p.school)}" title="${[g.name, timeOf(g)].filter(Boolean).join(', ')}.${why ? ` ${why}.` : ''}">${date(dayOf(g))} ${!g.neutral && g.away === p.school ? 'at' : 'vs'} ${g.against}</a> ${outTag(x, '')}`] : '';
}

export function gameCard(g, show = 4) {
  const day = dayOf(g);
  return h`<a class="gm-card surface" href="#watch/${encodeURIComponent(g.home)}" style="${raw(schoolStyle(g.home))}">
    <span class="gm-when"><b>${weekday(day)}, ${date(day)}</b><span>${timeOf(g)}</span>${roundPill(g)}</span>
    <span class="gm-vs">${g.sides.map((s, i) => h`${i ? h`<i>${g.neutral ? 'vs' : 'at'}</i>` : ''}<span>${schoolLogo(s.school, 40)}<b>${s.school}</b></span>`)}</span>
    <span class="gm-name">${g.name || dash}</span>
    <span class="gm-best">${g.best.slice(0, show).map(p => h`<span><i>${p.board_rank}</i><b>${p.name}</b><small>${p.group}</small></span>`)}</span>
    <span class="gm-foot">${topText(g)} · ${plural(g.n, 'prospect')}</span></a>`;
}
