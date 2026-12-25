// What the experts' mock drafts say, on the player page, on a team's page and next to the simulations. Logic: ../mocks.js
import { h, raw } from './dom.js';
import { face } from './face.js';
import { logo, teamArt, playerStyle } from './art.js';
import { src, statTiles } from './parts.js';
import { num, pct, date, dash } from './fmt.js';
import { mockOf, gapsOf, spanOf } from '../mocks.js';

export const mockDates = D => src('published', `${D.mocks.sources.length} mock drafts, ${spanOf(D)}`);
export const mockLinks = D => h`<p class="note mk-links">The lists: ${D.mocks.sources.map((s, i) => h`${i ? ', ' : ''}<a class="u" href="${s.link}" target="_blank" rel="noopener" title="${date(s.date)}">${s.author} (${s.source})</a>`)}.</p>`;

const KNOWN = 50;       // a player the boards have this high gets a line when no list has him in round 1
export function mockSection(D, p) {
  const m = mockOf(D, p);
  if (!m || (!m.n && !(p.consensus_rank <= KNOWN))) return '';
  return h`<section aria-labelledby="plMockH"><div class="pl-head"><h3 id="plMockH">In expert mock drafts</h3>${mockDates(D)}</div>
    <div class="pl-card pl-mocks">${m.n ? h`${statTiles([{ value: `${m.n} of ${m.of}`, label: 'In round 1', tip: 'mock.in' }, { value: num(m.avg, 1), label: 'Average pick', tip: 'mock.avg', note: m.best === m.worst ? '' : `${m.best} to ${m.worst}` }], { cols: 2 })}
      <div class="pl-teams"><span class="label">Who takes him</span>${m.teams.map(([t, n]) => h`<a class="pl-team" href="#team/${t}">${logo(t, 30)}<span>${teamArt(t).nick}</span><b>${n}</b></a>`)}</div>`
      : h`<p>None of the ${m.of} lists has him in round 1.</p>`}
      ${mockLinks(D)}</div></section>`;
}

const gapRow = ({ p, m, s }) => h`<li style="${raw(playerStyle(p))}"><a href="#player/${p.id}">${face(p, 'round')}<span class="mk-who"><b>${p.name}</b><small>${p.group} · ${p.school}</small></span>
  <span data-tip="mock.mid"><b>${m.mid == null ? 'Later' : num(m.mid, 0)}</b><small>${m.n} of ${m.of}</small></span><span data-tip="mock.ours"><b>${s.p50}</b><small>${pct(s.r1)}</small></span></a></li>`;
export function mockGaps(D, sims) {
  const { experts, ours } = gapsOf(D, sims);
  if (!experts.length && !ours.length) return '';
  const list = (title, rows) => h`<div class="surface mk-gap"><h3>${title}</h3><p class="mk-cols" aria-hidden="true"><span>Experts</span><span>Our drafts</span></p>${rows.length ? h`<ol>${rows.map(gapRow)}</ol>` : h`<p class="muted">${dash}</p>`}</div>`;
  return h`<section class="sm-sec mk-sec"><div class="sm-head"><h2>Where the experts disagree</h2><span class="note">${mockDates(D)} ${src('computed', 'Our drafts')} The middle pick of each side. Under it: how many lists, and how many of our drafts, have him in round 1.</span></div>
    <div class="mk-two">${list('The experts take them earlier', experts)}${list('Our drafts take them earlier', ours)}</div>${mockLinks(D)}</section>`;
}
