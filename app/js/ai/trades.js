// The AI-to-AI trade market. Pure logic.
//
// When an AI team is on the clock, every AI team whose next pick is within reach asks itself: will the player I
// want be gone by my pick? Its gain from moving up is what it expects with this pick minus what it expects with
// its own (market.js, from the other teams' boards). The team on the clock asks the chart gap plus its margin,
// plus a share of what it loses in players beyond the chart (a deep tier makes it cheap; a player it loves makes
// it dear). A deal is possible when the buyer's most is above the seller's ask. The buyer pays in later picks
// this year or 2028 picks, and the seller sometimes hands back a later pick to even it out. Which possible deals
// get done is friction, set per round, and in round 1 per pick, so the counts match real draft weekends.
// A few trades a year send a veteran for a pick; those are here too.

import { buyerMax, sellerAsk, findPackage, spareAssets, giveBacks, assetValue, invalidate, label, isCurrent, isFuture, isPlayer,
  picksOf } from './market.js';
import { NEED_FEATURES, needOf } from './model.js';

// How keen a team is to trade, against the league (1 = average), from its GM's record when known.
export function propensity(state, team, side) {
  const t = state.teams.teams[team];
  const pr = t?.front_office?.profile ?? {};
  const v = side === 'up' ? pr.trade_up_rate : pr.trade_down_rate;
  if (v != null) return v;
  const h = t?.habits?.draft_trades_per_year;
  return h != null && state.avgTradeRate ? Math.sqrt(h / state.avgTradeRate) : 1;
}

// How likely these two do business at pick k, against any other pair (1): rivals in a division trade half as often, and a team that has just
// moved down hardly pays to come back up to a pick right behind the one it sold (TUNING.trades division and buyBack).
export function goodPartners(state, buyer, seller, k) {
  const tr = state.tuning, home = t => state.teams.teams[t]?.division;
  const at = state.picks[k].overall;
  let back = 1;
  for (const t of state.tradeLog) {
    if (t.seller !== buyer || t.withPlayer) continue;
    const sold = Math.min(...t.gotAssets.filter(isCurrent).map(p => state.picks[p].overall));
    if (sold < at) back = Math.min(back, onLine(tr.buyBack, at - sold));
  }
  return back * (home(buyer) && home(buyer) === home(seller) ? tr.division : 1);
}

// Moves assets between two teams and logs the trade. `a` gives `giveA`, `b` gives `giveB`.
export function executeTrade(state, a, b, giveA, giveB, note = '', meta = {}) {
  const move = (x, from, to) => {
    if (isCurrent(x)) { state.picks[x].owner = to; state.picks[x].target = null; return; }
    if (isPlayer(x)) return;
    const list = state.future[from] ?? [];
    const n = list.findIndex(f => f.round === x.round && f.original === x.original && (f.season ?? state.year + 1) === (x.season ?? state.year + 1));
    if (n < 0) return;
    const [f] = list.splice(n, 1);
    (state.future[to] ??= []).push({ ...f, owner: to });
  };
  const la = giveA.map(x => label(state, x)), lb = giveB.map(x => label(state, x));
  for (const x of giveA) move(x, a, b);
  for (const x of giveB) move(x, b, a);
  const first = list => Math.min(Infinity, ...list.filter(isCurrent));
  // The buyer is the team that gets the earliest pick of this draft.
  const aUp = first(giveB) < first(giveA);
  const [buyer, seller, got, gave, gotA, gaveA] = aUp ? [a, b, lb, la, giveB, giveA] : [b, a, la, lb, giveA, giveB];
  const up = first(gotA), down = first(gaveA);
  const v = (list, team) => list.reduce((s, x) => s + assetValue(state, team, x), 0);
  state.tradeLog.push({
    at: state.next, round: state.picks[state.next]?.round ?? 7, buyer, seller, got, gave, note,
    gotAssets: gotA, gaveAssets: gaveA,
    slotsMoved: Number.isFinite(up) && Number.isFinite(down) && ![...giveA, ...giveB].some(isPlayer)
      ? state.picks[down].overall - state.picks[up].overall : null,
    withFuture: [...giveA, ...giveB].some(isFuture), withPlayer: [...giveA, ...giveB].some(isPlayer),
    downAdds: gotA.filter(isCurrent).length > 1 || gotA.some(isFuture),
    // Price on the market chart: what the buyer paid over what it got.
    price: v(gotA, '_market') ? v(gaveA, '_market') / v(gotA, '_market') : null,
    user: !!meta.user,
  });
  state.tradesThisRound++;
  invalidate(state);
}

// The deals that work at pick k with seller s, best first. `buyers` limits who is asked.
export function workableDeals(state, k, s, { buyers = null, extraMargin = 0 } = {}) {
  const round = state.picks[k].round, tr = state.tuning;
  const W = tr.window[round - 1];
  const first = new Map();
  for (let m = k + 1; m < Math.min(state.picks.length, k + 1 + W); m++) {
    const o = state.picks[m].owner;
    if (o !== s && !first.has(o) && state.picks[m].player == null) first.set(o, m);
  }
  const out = [];
  for (const [b, j] of first) {
    if (buyers ? !buyers(b) : state.userTeams.has(b)) continue;
    const bm = buyerMax(state, b, k, j);
    if (!bm || bm.max <= 0) continue;
    const sa = sellerAsk(state, s, k, j, bm.target, extraMargin);
    if (sa.ask > bm.max) continue;
    out.push({ b, j, bm, sa, room: bm.max - sa.ask });
  }
  // The keenest buyers call first: room as a share of the price.
  return out.sort((x, y) => y.room / Math.max(1, y.sa.ask) - x.room / Math.max(1, x.sa.ask));
}

// The value at x on a line through [[x, y], ...], flat beyond its ends.
export function onLine(points, x) {
  const n = points.findIndex(p => p[0] >= x);
  if (n <= 0) return n ? points.at(-1)[1] : points[0][1];
  const [[x0, y0], [x1, y1]] = points.slice(n - 1, n + 1);
  return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
}

// One trade check at the pick on the clock. Returns the trade logged, or null.
export function tryMarket(state) {
  const k = state.next;
  const pk = state.picks[k];
  if (!pk || pk.player != null || pk.target != null) return null;
  const s = pk.owner;
  if (state.userTeams.has(s)) return null;
  const tr = state.tuning, round = pk.round;
  if (state.tradesThisRound >= tr.maxPerRound[round - 1]) return null;
  if (tryVeteran(state)) return state.tradeLog.at(-1);
  let asked = 0;
  for (const d of workableDeals(state, k, s)) {
    // A team moves up for the first player on its whole list. When that is somebody nobody else is after, it stays where it is.
    if (state.firstFn(state, d.b) !== d.bm.target) continue;
    if (++asked > 3) break;
    // Any package between the seller's ask and the buyer's most works; they settle near a point in between.
    const target = d.sa.ask + state.r() * tr.split * d.room;
    const pkg = findPackage(state, {
      payer: d.b, payee: s, need: d.sa.ask, cap: d.bm.max, target,
      payerAssets: spareAssets(state, d.b, d.j), payeeAssets: giveBacks(state, s, d.j), freeFuture: state.r() < tr.futureShare, least: 1,
      give: tr.slack * (round === 1 ? onLine(tr.slackTop, pk.overall) : 1),
    });
    if (!pkg) continue;
    // Friction: a workable deal still needs both sides to make the call and agree in time. Teams with more
    // room are keener, against the price and against what the pick is worth.
    const keen = Math.min(1, d.room / Math.max(1, 0.25 * d.bm.gap)) * Math.min(1, d.room / Math.max(1e-9, tr.effort[round - 1] * assetValue(state, '_market', k)));
    const have = t => state.picks.reduce((n, p) => n + (p.owner === t), 0);
    const p = tr.dealRate[round - 1] * (round === 1 ? onLine(tr.dealTop, pk.overall) : 1) * propensity(state, d.b, 'up') * propensity(state, s, 'down') * goodPartners(state, d.b, s, k) * keen
      * Math.exp(tr.crowd * (have(d.b) - have(s)));
    if (state.r() >= p) continue;
    executeTrade(state, d.b, s, [d.j, ...pkg.extras], [k, ...pkg.back],
      d.bm.isQB ? 'moved up for a quarterback' : d.sa.loss < 0.5 * d.sa.gap ? 'moved down from a deep tier' : '');
    state.picks[k].target = d.bm.target;
    // What both sides were after, for the export: the most the buyer would pay, the least the seller took (each on its own chart), and the
    // chance the buyer's player would have been gone by its own pick.
    return Object.assign(state.tradeLog.at(-1), { target: d.bm.target, most: d.bm.max, least: d.sa.ask, risk: d.bm.risk });
  }
  return null;
}

// Veteran-for-pick trades (2 a draft: 32 on draft days since 2011, half of them for a pick after 175, two for a first). The team on the
// clock gives this pick for a player at a position it needs, from a team that doesn't need him as much: it has his replacement in mind or
// can't pay him next year. A team's own quarterback stays, unless it took a new one in round 1 of this draft (as Arizona did with Josh Rosen
// in 2019). The pick on the clock is the price. The veteran's value is estimated: the market value of the pick his role, age, pedigree and
// place among the starters at his position (quality, 0 to 1) are worth, less for a position that is paid less.
export function vetValue(v) {
  const slot = 8 + 150 * Math.max(0, 1 - v.snap_share) + 6 * Math.max(0, (v.age ?? 27) - 26) +
    (v.draft_pick == null ? 25 : v.draft_pick <= 32 ? 0 : v.draft_pick <= 100 ? 10 : 25) + 50 * (1 - (v.quality ?? 0.5));
  return slot;
}

export function tryVeteran(state) {
  const tr = state.tuning;
  if (!tr.vetRate) return false;
  const k = state.next, pk = state.picks[k], s = pk.owner, round = pk.round;
  if (state.r() >= tr.vetRate[round - 1]) return false;
  const worth = state.charts.per._market.chart(pk.overall), pays = Object.fromEntries(tr.vetPos);
  const needs = Object.keys(state.T[s].need).filter(g => !['K', 'P', 'LS'].includes(g)).map(g => [g, needOf(state.C, state.T[s], g, round)]).filter(([, x]) => x > 0);
  const year = state.year;
  const replaced = v => state.picks.some(p => p.round === 1 && p.owner === v && p.player != null && state.P[p.player].group === 'QB');
  const offers = [];
  for (const [g, need] of needs) for (const v of state.teamIds) {
    if (v === s || state.userTeams.has(v)) continue;
    const st = state.teams.teams[v].needs?.[g]?.starters ?? [];
    if (g === 'QB' ? !replaced(v) : needOf(state.C, state.T[v], g, round) > 0) continue;        // the other team needs him too
    for (const p of st) {
      if (state.vetsMoved?.has(p.name) || p.age == null || p.age < 23 || p.age > 32 || (p.snap_share ?? 0) < 0.2) continue;
      if (p.contract_end !== year) continue;   // in the last year of his deal: after it he is a free agent, not theirs to trade
      // The pick on the clock is the price. On day 3 a part-time player or a starter his team won't pay goes for far less than his role says.
      const val = 0.8 * (pays[g] ?? 1) * state.charts.per._market.chart(vetValue(p));
      if (val < 0.8 * worth || val > tr.vetMost[round - 1] * worth) continue;
      offers.push({ v, p, g, val: Math.min(val, 0.98 * worth), pull: need });
    }
  }
  if (!offers.length) return false;
  // Who is really for sale differs from year to year: the better he is and the more the team needs him, the likelier it is him (estimated).
  let x = state.r() * offers.reduce((a, o) => a + o.pull, 0);
  const best = offers.find(o => (x -= o.pull) <= 0) ?? offers.at(-1), { g } = best;
  const pv = assetValue(state, best.v, k), ps = assetValue(state, s, k);
  // The veteran's team wants the pick to be worth him; the buyer pays more for a big need (estimated 30%).
  const sellerNeed = best.val * (1 + tr.margin) - pv;
  const buyerCap = best.val * 1.3 - ps;
  if (buyerCap < 0) return false;
  const pkg = findPackage(state, { payer: s, payee: best.v, need: sellerNeed, cap: buyerCap,
    payerAssets: [], payeeAssets: picksOf(state, best.v, k + 1).slice(-4), backOnly: true });
  if (!pkg) return false;
  const asset = { player: best.p.name, group: g, from: best.v, value: best.val };
  (state.vetsMoved ??= new Set()).add(best.p.name);
  executeTrade(state, s, best.v, [k, ...pkg.extras], [asset, ...pkg.back], `traded for a veteran ${g}`);
  // Needs change: the buyer's need at his position eases, the seller's grows (estimated sizes).
  const sn = state.T[s].need[g], vn = state.T[best.v].need[g];
  if (g === 'QB') for (const r of Object.keys(state.T[s].qb)) state.T[s].qb[r] -= 2;
  else {
    for (let n = 0; n < sn.length; n++) sn[n] *= 0.5;
    vn[NEED_FEATURES.indexOf('snap')] -= best.p.snap_share;
    vn[NEED_FEATURES.indexOf('open')] += best.p.snap_share;
  }
  delete state.base[s]; delete state.base[best.v];
  invalidate(state, [s, best.v]);
  return true;
}
