// What a swap of picks is worth (#trade): at the prices real teams paid, on the old Jimmy Johnson chart, and by the careers players had.
// Pure logic (tests/trade-calc.test.js). data/past-trades.json has every real swap since 2011 (pipeline/trade_history.py).
//
//   pricer(D)                  -> { now(no), later(slot) }: a pick's value on each chart, and that of one in next year's draft
//   assets(D, P, team)         -> what the team can give: [{ key (stays the same when the order changes), no, slot, round, from, later, comp, v: { market, jimmy, career } }], best first
//   partner(D, team)           -> the team in front of it that it could really trade up with (behind it, for the first two teams)
//   weigh(D, a, b)             -> { up, ratio, kind }: who moves up ('a' or 'b'), how much he pays for each point he gets, and what that means
//   evenUp(D, a, b, free)      -> up to three ways to make it fair: { side, add: [assets] }. free = what each side still has
//   alike(D, trades, up, down) -> the real swaps closest to it
import { buildPicks, makeValue } from './draft.js';
import { makeCharts, futureSlot } from './ai/market.js';

export const CHARTS = [['market', 'What real teams paid', 'computed'], ['jimmy', 'Jimmy Johnson chart', 'published'], ['career', 'Careers of the players', 'computed']];
const LATE = 32;      // on the two older charts a pick of next year counts as one a round later (published rule of thumb)

export function pricer(D) {
  const career = makeValue(D.value_chart), { base, mc } = makeCharts(D.trade_market, D.teams, career), old = new Map(D.value_chart.points.map(p => [p.pick, p.jimmy_johnson])), jimmy = no => old.get(Math.min(262, Math.max(1, Math.round(no)))) ?? 1;
  return { now: no => ({ market: base(no), jimmy: jimmy(no), career: career(no) }), later: slot => ({ market: mc.future_factor * base(slot), jimmy: jimmy(slot + LATE), career: career(slot + LATE) }) };
}

export function assets(D, P, team) {
  const now = buildPicks(D.teams).filter(p => p.owner === team).map(p => ({ key: p.comp ? `c${p.overall}` : `p${p.original}${p.round}`, no: p.overall, slot: p.overall, round: p.round, from: p.original === team ? null : p.original, comp: p.comp, later: false, v: P.now(p.overall) }));
  const next = (D.teams.teams[team].future_picks ?? []).map((f, i) => { const slot = futureSlot({ teams: D.teams }, f); return { key: `f${i}`, no: null, slot, round: f.round, from: f.original === team ? null : f.original, comp: false, later: true, v: P.later(slot) }; });
  return [...now, ...next];
}

export function partner(D, team) {
  const firsts = new Map();
  for (const p of buildPicks(D.teams)) if (!firsts.has(p.owner)) firsts.set(p.owner, p.overall);
  const no = firsts.get(team), others = [...firsts].filter(([t]) => t !== team), front = others.filter(([, n]) => n < no), goal = front.length > 1 ? no * 0.65 : no + 8;
  return (front.length > 1 ? front : others).reduce((x, y) => (Math.abs(y[1] - goal) < Math.abs(x[1] - goal) ? y : x))[0];
}

export const sum = (list, chart) => list.reduce((s, x) => s + x.v[chart], 0);
const first = list => Math.min(...list.filter(x => !x.later).map(x => x.no), Infinity);

// The team that gets the earliest pick moves up. Eight of ten real teams that did paid between p10 and p90 of what they got.
export function weigh(D, a, b) {
  if (!a.length || !b.length) return null;
  const up = first(a) === first(b) ? (sum(a, 'market') <= sum(b, 'market') ? 'a' : 'b') : first(a) < first(b) ? 'b' : 'a';
  const [gives, gets] = up === 'a' ? [a, b] : [b, a], ratio = sum(gives, 'market') / sum(gets, 'market'), { p10_ratio: low, p90_ratio: high } = D.trade_market.market_chart;
  return { up, ratio, low, high, kind: ratio < low ? 'cheap' : ratio > high ? 'dear' : 'fair' };
}

// One to four picks more from the side that gives too little: as few as it takes, then the closest. No two ways start with the same pick, and none is another one plus something
export function evenUp(D, a, b, free) {
  const w = weigh(D, a, b);
  if (!w || w.kind === 'fair') return [];
  const short = sum(a, 'market') < sum(b, 'market') ? 'a' : 'b', gap = Math.abs(sum(a, 'market') - sum(b, 'market')), have = free[short];
  const more = (n, from = 0) => (n ? have.slice(from).flatMap((x, i) => more(n - 1, from + i + 1).map(rest => [x, ...rest])) : [[]]);
  const ways = [1, 2, 3, 4].flatMap(n => more(n)).map(add => ({ side: short, add, miss: Math.abs(sum(add, 'market') - gap), fits: weigh(D, short === 'a' ? [...a, ...add] : a, short === 'b' ? [...b, ...add] : b).kind === 'fair' }))
    .filter(x => x.fits).sort((x, y) => x.add.length - y.add.length || x.miss - y.miss);
  const out = [];
  for (const x of ways) if (out.length < 3 && !out.some(y => y.add[0] === x.add[0] || y.add.every(k => x.add.includes(k)))) out.push(x);
  return out;
}

// How far a real swap is from this one: the earliest pick on each side, on the scale of rounds (16 to 32 is as far as 32 to 64), and next year's picks
export function alike(D, trades, up, down, n = 5) {
  const to = first(down), from = first(up);
  if (!Number.isFinite(to) || !Number.isFinite(from)) return [];
  const P = pricer(D), next = up.some(x => x.later), far = (x, y) => Math.abs(Math.log(x / y));
  const worth = (year, [picks, later]) => sum([...picks.map(no => ({ v: P.now(no) })), ...later.map(([, round]) => ({ v: P.later((round - 1) * 32 + 16) }))], 'market');
  return trades.map(([year, mover, other, gives, gets]) => ({ year, mover, other, gives, gets, from: gives[0][0], to: gets[0][0], ratio: gives[2].length || gets[2].length ? null : worth(year, gives) / worth(year, gets),
    far: far(gets[0][0], to) + far(gives[0][0], from) + (next === !!gives[1].length ? 0 : 0.25) }))
    .sort((x, y) => x.far - y.far || y.year - x.year).slice(0, n);
}
