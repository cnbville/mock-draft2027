// Who rose and who fell on the public boards: each source's newest list against its own list of at least four weeks before
// (data/board_moves.json, made by pipeline/board_moves.py). Pure. Tests: tests/moves.test.js
//
//   moveOf(D, p)    null without two lists, or {up, was, now, more, parts: [{label, short, from, to, was, now}]}
//     up        how often his rank halved, on average over the sources: 1 from 100 to 50 or from 10 to 5, -1 the other way. So ten places near
//               the top count for more than ten places at the end, as they do in a draft. A source counts by its weight in the consensus
//     was, now  the ranks behind it, averaged in the same way. A list he is not on counts as the place after its last one
//     more      'was' or 'now' when he was off a list there, so that average is only a floor
//     parts     the published ranks, null for not on that list
//   moveText(m)     'CBS 100 to 10, NFL Draft Buzz new at 53'
//   spanText(m)     '88 to 11', with a plus where it is only a floor
//   sinceText(D)    the month of the oldest list, 'October', or '' without any
//   movers(D, n)    the n players who rose the most
import { dateLong } from './ui/fmt.js';

export function moveOf(D, p) {
  const S = D.board_moves?.sources, two = D.board_moves?.players?.[p.id];
  if (!S?.length || !two) return null;
  const parts = [], sum = { was: 0, now: 0, w: 0 }, off = { was: false, now: false };
  S.forEach((s, i) => {
    if (!two[i]) return;
    const [was, now] = two[i];
    parts.push({ label: s.label, short: s.short, from: s.from, to: s.to, was, now });
    sum.was += s.weight * Math.log2(was ?? s.was + 1);
    sum.now += s.weight * Math.log2(now ?? s.now + 1);
    sum.w += s.weight;
    if (was == null) off.was = true;
    if (now == null) off.now = true;
  });
  if (!parts.length) return null;
  const was = sum.was / sum.w, now = sum.now / sum.w;
  return { up: +(was - now).toFixed(6), was: Math.round(2 ** was), now: Math.round(2 ** now), more: off, parts };
}

export const partText = ({ was, now }) => (was == null ? `new at ${now}` : now == null ? `${was}, now off` : was === now ? `still ${now}` : `${was} to ${now}`);
export const moveText = m => m.parts.map(x => `${x.short} ${partText(x)}`).join(', ');
export const spanText = m => `${m.was}${m.more.was ? '+' : ''} to ${m.now}${m.more.now ? '+' : ''}`;
export function sinceText(D) {
  const first = (D.board_moves?.sources ?? []).map(s => s.from).sort()[0];
  return first ? dateLong(first).split(' ')[0] : '';
}
export function movers(D, n) {
  return D.prospects.map(p => [p, moveOf(D, p)]).filter(([, m]) => m?.up > 0).sort((a, b) => b[1].up - a[1].up || a[0].board_rank - b[0].board_rank).slice(0, n);
}
