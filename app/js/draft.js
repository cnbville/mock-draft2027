// The mock draft engine. Pure logic, no page code, so it runs in the browser, in Node tests and in the backtest.
//
// How an AI team picks: app/js/ai/model.js scores every available player for that team (talent, position by
// round, needs, scheme fit, GM tastes, testing, flags, runs), with weights fitted on real drafts
// (app/data/ai_model.json). Each simulated draft adds three layers of noise: the league's view of a player, each
// team's own view, and the call on the day.
// How trades work: app/js/ai/market.js. Every team values picks on a chart fitted to real draft-day trades
// (with its own GM's slant), and values the player it would take at a pick through its own board. A trade
// happens when the team moving up gains more than the team moving down asks, both ways and in every round.
// Your offers get the same judgement, plus counteroffers, plain reasons, memory and the clock (app/js/ai/offers.js).

import { GROUPS, compile, features, playerFacts, teamFacts, dot, bucketOf, slotOf, SLOT_ROUND, needOf, teamNeeds, tookTerms, topPull } from './ai/model.js';
import { makeCharts, futureValue, assetValue, isCurrent, label, waiting } from './ai/market.js';
import { tryMarket } from './ai/trades.js';
import { evaluateOffer as evalOffer, executeTrade, makeCalls, callStillGood, offersOf, onTable, CLOCK } from './ai/offers.js';
import { parts } from './ai/why.js';

// Numbers that are not fitted to data are here, labelled estimated. Fitted ones come from ai_model.json.
export const TUNING = {
  candidates: 150,          // players each pick looks at (the best on the shared board, plus the top 4 at each position)
  perGroup: 4,
  // The day's draw decides between players this close to the first on a team's list, by round, in units of the draw (4: down to one fiftieth of
  // his odds). Whoever is further behind isn't in the talk: before this limit a team took the 35th on its own list now and then. None on day 3,
  // where it makes no difference (tested on five real drafts).
  dayReach: [4, 4, 4],
  // Noise shares (of the logit's day-to-day spread): the league's view of a player, each team's own view, and
  // the day itself. Fitted in the backtest to real drafts' falls and ranges (ai_model.json overrides these).
  // scale: the whole spread against the fitted logit's. Below 1, the AI is surer than a single-pick fit says: the fit's
  // spread also holds what the model can't see (visits, medicals), which real teams know, so sims spread too wide.
  // day: the day's own noise by round, against that spread. Below 1 only in round 1, where Raichel saw too many picks nobody understood: at 0.7
  // the drafts of 2020 to 2026 are as well foretold as at 1, and picks 25 places ahead of the board go from 1.0 to 0.8 a draft (2027 class).
  noise: { shared: 0.3, team: 0.3, tail: 4, varianceScale: 0.15, scale: 1, day: [0.7, 1, 1, 1, 1, 1, 1] },
  // How much what a team already took at a position counts, against the fitted weights (no quarterbacks). The day's noise is smaller than the
  // fit's, so at 1 teams spread their picks too evenly: 7% took the same position twice with their first three (of the first 100), 50% with
  // their first six. Tuned to the drafts of 2017 to 2026: 13% and 62%.
  again: 0.75,
  // The same position a second time in round 1, on top of that (a log, added). Of the 103 teams with two or more first-round picks since 2000, 3 did
  // it (computed). The six drafts of the fit have too few such teams to show it: at 0 it was 4% with the free data and 6% with PFF, now 3% in both.
  againFirst: -0.5,
  // Round 1, by position: added to the fitted weights (a log: 0.35 is 1.4 times the odds), where many more drafts than those six know better.
  // Safeties: 3 went in round 1 in the six, 17 in the twelve drafts since 2015, and the eight expert mocks for 2027 have 1.5 each. Between the two.
  // Tight ends: 12 in the twelve drafts, 1.35 a draft in tests of the six (computed; the sizes are estimated).
  round1: { S: 0.35, TE: -0.3 },
  // A team whose next pick is at most `window` picks away weighs the two together (ai/market.js, waiting). share: how much of the next pick
  // counts, 1 = as much as this one (estimated: teams have too few such picks to fit it).
  plan: { window: 24, share: 1 },
  trades: {
    window: [40, 40, 32, 32, 32, 32, 32],      // how far behind a buyer can be, by round (slots; estimated)
    // Chance a workable deal gets done when a team calls, by round (most don't: minutes, few calls, cold feet).
    // Tuned with overconfidence so that each round has as many trades as in the drafts of 2016 to 2026: 5.5, 7, 5.6, 5.6, 5, 3 and 0.8,
    // and two more with a veteran (150 test drafts, with those: 5.4, 6.9, 5.6, 6.1, 5.6, 3.2 and 1.1).
    dealRate: [0.09, 0.124, 0.053, 0.055, 0.09, 0.17, 0.8],
    // Round 1: [pick, times that rate], a straight line in between. A deal is rarest at the top: on the 16 draft days from 2011 to 2026 the
    // first pick never moved, picks 2 to 5 moved 0.4 times a year, 6 to 10 once, 11 to 20 1.1 times and 21 to 32 2.7 times.
    dealTop: [[1, 0.02], [2, 0.28], [5, 0.55], [8, 1], [15, 0.36], [22, 1], [32, 2.1]],
    // Nobody calls to gain next to nothing: a deal with less room than this share of the pick's value is less likely. Round 1 only, where
    // moves of one or two spots cost little (tuned with overconfidence so that teams move as far as in the 84 real trades since 2011).
    effort: [0.03, 0, 0, 0, 0, 0, 0],
    // A team with many picks in this draft has no room for them all and rather bundles them; a team with few wants more. A deal is this much
    // likelier (in the exponent) for each pick the team moving up has more than the team moving down.
    crowd: 0.2,
    // Rivals in a division trade half as often as other pairs: 5% of the 359 real trades of 2016 to 2026, where 10% would be chance (3 of 31).
    division: 0.5,
    // One more pick in round 1 for a team that picks next in round 2 or later: [from this many picks there on, how eager it still is]. On the draft
    // days of 2002 to 2026, 28 of 651 teams with one pick in round 1 bought another and 5 of 70 with two, and test drafts have as many without
    // this. But none of the 14 teams with three or more since 1980 did. Tuned so that the 2027 Jets do in about one draft of 45.
    moreFirsts: [[0, 1], [3, 0.7], [4, 0.5]],
    // A team that moved down hardly pays to come right back up: [picks behind the one it sold, times the chance], a straight line in between.
    // In a real draft 0.7 teams do so within ten picks and 1.6 within the next ten (the same trades).
    buyBack: [[1, 0.2], [10, 0.25], [15, 0.7], [25, 1]],
    maxPerRound: [12, 12, 12, 10, 10, 10, 10],  // a safety cap only
    attachment: 0.6,        // how much a team on the clock charges for loving its player (share of the gap)
    // How much a buyer pays over the gain it expects, by round. Teams overrate the right to choose (Massey and
    // Thaler, "The Loser's Curse", 2013), and on day 3 the model's own read of the risk is too calm, so these are
    // fitted: with dealRate they make trade counts, distances and prices match real draft weekends (round 1: 2011-2026, others 2018-2023).
    overconfidence: [2, 2.6, 5.5, 6, 5, 5, 5],
    trust: 0.5,             // share of its own read a team puts on the line when it values players on its board
    eager: 0.15,            // how much below chart a team with a deep tier takes to move back (share of the gap)
    split: 1,               // they settle anywhere between the seller's ask and the buyer's most
    qbUrgency: 1.35,        // a QB-needy buyer pays more for a QB
    margin: 0.02,           // the team moving down wants a little more than chart value
    maxOverpay: 1.35,       // the most a buyer pays over the chart gap (more for a QB it needs; estimated)
    // Simple deals win: each extra pick counts against a package (share of the price). Tuned to the 389 real draft-day trades of 2014 to
    // 2026: the team moving down ends with one more pick in 56% of them, with two or more in 10%.
    assetFuss: 0.4,
    counterFuss: 0.15,      // the same in a counteroffer to you, as a share of what your offer is short (estimated)
    giveIn: 0.5,            // a team that called opens below its limit; each counter of its own gives up this share of the room left (estimated)
    futureShare: 0.35,      // how often the buyer puts next year's picks on the table from the start (24% of the real ones have one; tuned)
    slack: 0.3,             // either side gives a little to get a deal done in minutes (share of the price; tuned)
    // Round 1: [pick, times that], a straight line in between. A team with one of the first picks has several callers and gives less away: the
    // real deals for picks 1 to 5 run from 0.94 to 1.18 of the chart (p10 to p75 of 12 trades since 2011).
    slackTop: [[1, 0.2], [5, 0.4], [10, 1]],
    // Chance per pick of a veteran-for-pick look, by round, from the 32 real draft-day trades with a veteran since 2011 (2 a draft): two for
    // a first-round pick, most for a pick on day 3 (median pick 175).
    vetRate: [0.02, 0.004, 0.017, 0.03, 0.028, 0.02, 0.026],
    vetMost: [1.35, 1.35, 2, 3, 6, 10, 20],   // how much better than the pick his role may look, by round (estimated)
    // What his position is worth: the pay of its ten best paid players against the receivers', 1 at most (computed, contracts of 2026)
    vetPos: [['QB', 1], ['EDGE', 1], ['WR', 1], ['DT', 0.87], ['CB', 0.81], ['OT', 0.76], ['IOL', 0.63], ['S', 0.56], ['RB', 0.5], ['LB', 0.48], ['TE', 0.45]],
    callRate: [0.6, 0.5, 0.45, 0.35, 0.35, 0.3, 0.3], // chance an interested AI team calls you, by round (estimated)
    // Chance a team shopping its pick rings you: it calls a few teams, mostly ones close behind it. By round, for the
    // average distance (estimated; about 8 calls in the first 100 picks, where every such team used to call).
    // In round 1 also times dealTop, so the first picks are hardly ever on offer.
    shopRate: [0.12, 0.1, 0.08, 0.05, 0.05, 0.05, 0.05],
    // How far below its price it opens (share of the price), by round: not at all on the first two days, where real prices sit close to the
    // chart; on day 3 the smallest pick you can add is often worth more than the gap, so there it takes the nearest one.
    openBelow: [0, 0, 0, 0.3, 0.3, 0.3, 0.3],
    // The most it asks for, against what you get (on the chart), by round. Nine of ten real moves up of 2016 to 2026 cost less than 1.09, 1.05,
    // 1.12, 1.15, 1.21 and 1.49 times that in rounds 1 to 6.
    askMost: [1.2, 1.2, 1.2, 1.2, 1.3, 1.5, 1.5],
    // Your offers only (the AI-to-AI market doesn't use these). Tuned on the offers test for 2020-2023 (every real
    // draft-day trade put to the AI both ways, and 15% short) and checked on 2024-2026.
    // callPremium: when you call to move up, the team wasn't shopping its pick, so it takes no deep-tier discount.
    // It then wants this share of its pick's value over its own ask, by round. In rounds 1-3 real prices sit within
    // a few percent of the chart, and its own ask (margin, love for its player) runs a little above that, so it
    // gives a bit back. On day 3 real prices scatter widely, so it holds at its ask.
    callPremium: [-0.08, -0.08, -0.08, 0, 0, 0, 0],
    // fairBuy: when you call to move back, a team with a player it likes at risk pays up to its chart gap plus this
    // share of your pick's value (day 3 buyers pay a bigger sweetener; computed from real prices), scaled by how
    // likely its player is gone by its own pick (full at fairRisk).
    fairBuy: [0.08, 0.08, 0.08, 0.16, 0.16, 0.16, 0.16],
    fairRisk: 0.05,
  },
  // Class grades. A player who falls does so for a reason (medicals, interviews), so `league` of his value is where the league had him in this
  // draft and the rest where the public board did. At one of the team's three biggest needs he counts for more, where it is set for less, and
  // least of all behind a quarterback who stays (estimated). With the public board alone, always taking the first name on it was the best class
  // of 32 every time.
  grades: { league: 0.5, top: 1.15, small: 0.85, qb: 0.5 },
};

export function rng(seed) {
  // mulberry32: small seeded random generator, so a seed gives the same draft every time.
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.normal = () => {
    const u = Math.max(r(), 1e-12), v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  r.gumbel = () => -Math.log(-Math.log(Math.max(r(), 1e-12)));
  r.t = nu => {
    // Student t: fat tails, so a few players a year fall (or rise) far more than the rest.
    let chi = 0;
    for (let k = 0; k < nu; k++) { const z = r.normal(); chi += z * z; }
    return r.normal() / Math.sqrt(chi / nu) * Math.sqrt((nu - 2) / nu);
  };
  // Where it is now, so that a saved draft goes on with the same numbers (draft-save.js).
  r.at = () => a;
  r.set = x => { a = x >>> 0; };
  return r;
}

export function makeValue(chart) {
  const v = new Map(chart.points.map(p => [p.pick, p.value]));
  return pick => v.get(Math.max(1, Math.min(262, Math.round(pick)))) ?? 1;
}

// Build the 257 picks: 224 owned picks plus 33 compensatory ones in rounds 3-7, at the end of their round.
export function buildPicks(teams) {
  // A full real pick list (past drafts, or this year's once compensatory picks are out) is used as it is.
  if (teams.picks.length >= 250 && teams.picks.every(p => p.overall != null)) {
    return teams.picks.slice().sort((a, b) => a.overall - b.overall)
      .map(p => ({ round: p.round, owner: p.owner, original: p.original ?? p.owner, comp: !!p.comp, overall: p.overall }));
  }
  const byRound = {};
  for (const p of teams.picks) (byRound[p.round] ??= []).push(p);
  const out = [];
  for (let r = 1; r <= 7; r++) {
    const list = byRound[r].slice().sort((a, b) => a.slot - b.slot);
    for (const p of list) out.push({ round: r, owner: p.owner, original: p.original, comp: false });
    // Projected (data/comp-picks-2027.csv): the league awards the real ones in March.
    for (const c of teams.comp_picks ?? []) if (c.round === r) out.push({ round: r, owner: c.team, original: c.team, comp: true, for: c.for });
  }
  out.forEach((p, i) => { p.overall = i + 1; });
  return out;
}

// A small default so the engine runs before a model is fitted (tests, first build). Fitted values replace it.
export const DEFAULT_MODEL = {
  weights: { 'talent|0': 1.7, 'talent|1': 1.05, 'talent|2': 0.9, 'offboard|1': -1, 'offboard|2': -2, 'taken|0': -0.6,
    'taken|1': -0.6, 'taken|2': -0.8, 'scarce|0': -0.5, 'scarce|1': -0.4, 'scarce|2': -0.2, 'need|exp_now|0': 0.15,
    'need|snap|0': -0.2, 'need|ped|0': -0.15, 'qb|r1': 1, 'qb|r2': 1, 'qb|late': 1, 'pos|K|0': -6, 'pos|P|0': -6, 'pos|LS|0': -8,
    'pos|K|1': -3, 'pos|P|1': -3, 'pos|LS|1': -5, 'pos|LS|2': -1.5, 'ath': 0.3 },
  noise: TUNING.noise,
};

// A team's needs before the draft (ai/model.js teamNeeds), and in the middle of one, up to a pick: without what the team already took.
export const needsOf = (D, team) => { const model = D.ai_model ?? DEFAULT_MODEL; return teamNeeds(compile(model), teamFacts(D.teams.teams[team], model)); };
export function needsNow(state, team, before = state.next) {
  const taken = {};
  for (const p of state.picks.slice(0, before)) if (p.owner === team && p.player != null) taken[state.P[p.player].group] = (taken[state.P[p.player].group] ?? 0) + 1;
  return teamNeeds(state.C, state.T[team], taken);
}

// noise: false gives the AI's single most likely draft (no random views, no day noise, no trades).
// record: true keeps what each team weighed at its pick (state.record, see weigh()), for the export. It doesn't change the draft.
export function newDraft({ prospects, teams, chart, model = DEFAULT_MODEL, market = null, seed = 1, allDeclare = false,
  trades = true, userTeams = [], combineDone = false, year = null, noise = true, record = false }) {
  const r = rng(seed);
  const value = makeValue(chart);
  const teamIds = Object.keys(teams.teams);
  const declared = prospects.map(p => (allDeclare ? p.p_declare > 0 : r() < p.p_declare));      // 0: you said he stays (calls.js)
  const C = compile(model);
  for (const [name, n] of Object.entries(C.idx)) if (/^(taken|again)\|/.test(name) && name !== 'again|QB') C.w[n] *= TUNING.again;
  C.w[C.idx['taken|r1']] += TUNING.againFirst;
  for (const [g, x] of Object.entries(TUNING.round1)) C.w[C.idx[`pos|${g}|r1`]] += x;
  // Everybody's place on the public boards among the players who are in this draft: the AI learned from boards made after the deadline.
  // The ones on no board come behind them, further back when more of the listed players entered than expected.
  const seat = p => (p.league != null ? p.league - 0.5 : p.consensus_rank);      // league: where you said the league has him (calls.js)
  const place = new Map(prospects.map((_, i) => i).filter(i => declared[i] && seat(prospects[i]) != null)
    .sort((a, b) => seat(prospects[a]) - seat(prospects[b])).map((i, k) => [i, k + 1]));
  const more = place.size - prospects.reduce((n, p) => n + (seat(p) != null ? p.p_declare : 0), 0);
  const P = prospects.map((p, i) => playerFacts(p, { combineDone, place: place.get(i), more }));
  const T = Object.fromEntries(teamIds.map(t => [t, teamFacts(teams.teams[t], model)]));
  const nz = { ...TUNING.noise, ...(model.noise ?? {}) };
  const tr = { ...TUNING.trades, ...(model.trades ?? {}) };
  // Noise layers, each a share of the logit's spread (a standard Gumbel has variance pi^2/6).
  const G2 = Math.PI ** 2 / 6;
  const on = noise ? 1 : 0;
  const k = nz.scale ?? 1;
  const sdS = on * k * Math.sqrt(nz.shared * G2), sdT = on * k * Math.sqrt(nz.team * G2);
  const scE = k * Math.sqrt(Math.max(0.05, 1 - nz.shared - nz.team));
  const shared = new Float64Array(P.length);
  for (let i = 0; i < P.length; i++) shared[i] = sdS * (1 + nz.varianceScale * P[i].variance) * r.t(nz.tail);
  const own = {};
  for (const t of teamIds) {
    const a = new Float64Array(P.length);
    for (let i = 0; i < P.length; i++) a[i] = sdT * (1 + nz.varianceScale * P[i].variance) * r.normal();
    own[t] = a;
  }
  const charts = makeCharts(market, teams, value);
  const state = {
    r, value, prospects, teams, teamIds, declared, userTeams: new Set(userTeams),
    picks: buildPicks(teams), next: 0, taken: new Map(), C, P, T, shared, own, scE, dayScale: nz.day, dayNoise: on, tuning: tr, charts,
    plan: { ...TUNING.plan, ...(model.plan ?? {}) },
    utilitiesFn: utilities, firstFn: firstChoice, baseFn: baseUtility, base: {},
    dynW: [0, 1, 2].map(b => ({ run: C.w[C.idx[`run|${b}`]], scarce: C.w[C.idx[`scarce|${b}`]] })),
    took: Object.fromEntries(GROUPS.map(g => [g, [1, 1, 2, 3, 4, 5, 6, 7].map(round => tookTerms(C, g, round))])), qbTop: C.w[C.idx['pos|QB|top']], qbAgain: C.w[C.idx['again|QB']],
    teamTaken: Object.fromEntries(teamIds.map(t => [t, {}])), firstPick: {}, recent: [], tradeLog: [], tradesThisRound: 0, round: 1,
    future: Object.fromEntries(teamIds.map(t => [t, (teams.teams[t].future_picks ?? []).map(f => ({ ...f, owner: t }))])),
    year: year ?? teams.draft_year ?? 2027, trades: trades && noise, firm: {}, clock: { pick: -1, used: 0 }, calls: [], callLog: [], offerLog: [],
    record: record ? [] : null, luck: null, mine: new Set(userTeams), marks: [],
    ordered: prospects.map((_, i) => i).sort((a, b) => P[b].talent - P[a].talent || prospects[b].board_value - prospects[a].board_value),
  };
  // Who a pick looks at first. A player behind the boards' first 300 names stands where the league sees him in this draft, so that one from
  // far down the list can go.
  const seen = i => P[i].talent + (P[i].offboard ? shared[i] : 0);
  state.look = state.ordered.slice().sort((a, b) => seen(b) - seen(a));
  state.avgTradeRate = teamIds.reduce((a, t) => a + (teams.teams[t].habits?.draft_trades_per_year ?? 1), 0) / teamIds.length || 1;
  return state;
}

export function available(state) {
  return state.ordered.filter(i => state.declared[i] && !state.taken.has(i));
}

// The players a pick considers, with each one's rank within his group among the players still available.
export function candidates(state) {
  const out = [];
  const seen = {};
  let n = 0;
  for (const i of state.look) {
    if (!state.declared[i] || state.taken.has(i)) continue;
    const g = state.P[i].group;
    seen[g] = (seen[g] ?? 0) + 1;
    if (n < TUNING.candidates || seen[g] <= TUNING.perGroup) out.push({ i, gr: seen[g] });
    n++;
  }
  return out;
}

const fbuf = [], SLOTS = SLOT_ROUND.length;
// A team's utility for player i at the current pick, without the day's noise. The part that doesn't change during
// the draft (everything but runs, scarcity, what the team already took and how early the pick is) is cached per team, player and round
// slot (model.js slotOf), so a whole draft stays fast.
const baseOf = (state, team) => state.base[team] ??= new Float64Array(state.P.length * SLOTS).fill(NaN);
export function baseUtility(state, team, i, s) {
  const base = baseOf(state, team);
  let u = base[i * SLOTS + s];
  if (Number.isNaN(u)) {
    const f = features(state.C, state.T[team], state.P[i], { round: SLOT_ROUND[s], taken: 0, run: 0, groupRank: 1 }, fbuf);
    u = base[i * SLOTS + s] = dot(state.C.w, f) + state.shared[i] + state.own[team][i];
  }
  return u;
}

// How a team scores each player of a list at a pick, without the day's draw. list: [{ i, gr }], gr = his rank within his group among the
// players still available.
export function utilities(state, team, list, round, overall = state.picks[state.next]?.overall) {
  const slot = slotOf(round), W = state.dynW[bucketOf(round)], base = baseOf(state, team), P = state.P;
  // What this moment does to every player of a group: the very top for quarterbacks, the team's own picks, a run on the position
  const now = GROUPS.map(g => {
    const tk = state.teamTaken[team][g] ?? 0, [each, once] = state.took[g][round];
    return { top: round === 1 && g === 'QB' ? topPull(state, team, overall) : 0, took: tk ? each * tk + once : 0, run: W.run * Math.min(4, state.recent.filter(x => x === g).length) };
  });
  return list.map(({ i, gr }) => {
    const x = now[P[i].gi], u = base[i * SLOTS + slot];
    return (Number.isNaN(u) ? baseUtility(state, team, i, slot) : u) + x.top + x.took + x.run + W.scarce * Math.log(gr);
  });
}
export const utility = (state, team, i, round, gr, overall) => utilities(state, team, [{ i, gr }], round, overall)[0];

// The first player on a team's whole list at this pick, without the day's draw.
export function firstChoice(state, team) {
  const list = candidates(state), u = utilities(state, team, list, state.picks[state.next].round);
  return list[u.indexOf(Math.max(...u))]?.i ?? null;
}

// How the team on the clock scores the players it looks at, before the day's draw: [{ i, gr, wait, s }]. s = utility plus what it saves by
// waiting for its next pick, when that is close (wait, 0 or below). A team that just traded up doesn't wait.
function scores(state, team) {
  const list = candidates(state), wait = state.picks[state.next].target == null ? waiting(state, team, list) : null, u = utilities(state, team, list, state.picks[state.next].round);
  return list.map(({ i, gr }, n) => ({ i, gr, wait: wait?.[i] ?? 0, s: u[n] + (wait?.[i] ?? 0) }));
}

// Ranked choices for a team at this pick (no day noise): [{ i, s }].
export function choices(state, team, n = 10) {
  if (!state.picks[state.next]) return [];
  return scores(state, team).sort((a, b) => b.s - a.s).slice(0, n);
}

// How far apart the day's draws are at this pick, and the lowest score a player can have and still be taken (dayReach).
const daySpread = state => Math.max(0.05, state.scE * (state.dayScale?.[state.picks[state.next].round - 1] ?? 1));
const lowest = (state, list) => Math.max(...list.map(x => x.s ?? x.score)) - (TUNING.dayReach[state.picks[state.next].round - 1] ?? Infinity) * daySpread(state);

function aiChoose(state, team) {
  const pick = state.picks[state.next];
  // A team that just traded up takes the player it moved up for.
  if (pick.target != null && !state.taken.has(pick.target) && state.declared[pick.target]) return pick.target;
  let best = null, bs = -Infinity;
  if (state.record) state.luck = new Map();
  const list = scores(state, team), least = lowest(state, list);
  for (const { i, s } of list) {
    const luck = state.dayNoise ? daySpread(state) * state.r.gumbel() : 0;
    if (s < least) continue;
    state.luck?.set(i, luck);
    if (s + luck > bs) { bs = s + luck; best = i; }
  }
  return best;
}

// What the team on the clock weighs, just before it takes player i: { list: its first `top` choices, i and the best player left on the shared
// board, considered: how many it looked at }. Each has his place on its list and the chance it takes him, both before the day's draw, and the
// parts of his score (ai/why.js). At your own pick it is what the AI would weigh for your team.
function weigh(state, i, top = 8) {
  const { owner: team, round } = state.picks[state.next];
  const all = scores(state, team).map(({ i, gr, wait, s }) => ({ i, gr, wait, score: s }));
  if (!all.some(x => x.i === i)) {         // a person can take someone the AI doesn't look at
    const ahead = state.look.slice(0, state.look.indexOf(i)).filter(n => state.P[n].group === state.P[i].group && state.declared[n] && !state.taken.has(n));
    all.push({ i, gr: ahead.length + 1, wait: 0, score: utility(state, team, i, round, ahead.length + 1) });
  }
  all.sort((a, b) => b.score - a.score);
  const least = lowest(state, all), odds = all.map(x => (x.score < least ? 0 : Math.exp((x.score - all[0].score) / daySpread(state)))), sum = odds.reduce((a, b) => a + b, 0);
  const next = state.ordered.find(n => state.declared[n] && !state.taken.has(n));
  const list = all.map((x, n) => ({ ...x, place: n + 1, chance: odds[n] / sum })).filter((x, n) => n < top || x.i === i || x.i === next)
    .map(x => ({ ...x, parts: parts(state, team, x.i, round, x.gr, x.wait, state.luck?.get(x.i) ?? 0) }));
  return { considered: all.length, drawn: !!state.luck, list };
}

// What a trade for a veteran changed at the teams in it.
export function movedNeeds(state) {
  const teams = [...new Set(state.tradeLog.filter(t => t.withPlayer).flatMap(t => [t.buyer, t.seller]))];
  return structuredClone(Object.fromEntries(teams.map(t => [t, { need: state.T[t].need, qb: state.T[t].qb }])));
}

// Where the draft stood when one of your picks came on the clock, before anybody called, so that you can go back there (draft-save.js backTo).
// Only in the draft room. Without a trade since the last one, the lists of who owns what are the same ones.
function mark(state) {
  const k = state.next, last = state.marks.at(-1);
  if (!state.record || last?.k === k || !state.mine.has(state.picks[k]?.owner)) return;
  const owned = last?.trades === state.tradeLog.length ? last : { owners: state.picks.map(p => p.owner), future: structuredClone(state.future), needs: movedNeeds(state) };
  state.marks.push({ k, random: state.r.at(), checked: state.marketChecked ?? null, tradesThisRound: state.tradesThisRound, recent: [...state.recent],
    firm: structuredClone(state.firm), moved: [...(state.vetsMoved ?? [])], trades: state.tradeLog.length, calls: state.callLog.length, offers: state.offerLog.length,
    owners: owned.owners, future: owned.future, needs: owned.needs });
}

export function makePick(state, i, how = 'ai') {
  mark(state);
  const pick = state.picks[state.next];
  const p = state.P[i];
  if (state.record) state.record[state.next] = weigh(state, i);
  state.luck = null;
  pick.player = i;
  pick.how = how;
  state.taken.set(i, state.next);
  const tk = state.teamTaken[pick.owner];
  tk[p.group] = (tk[p.group] ?? 0) + 1;
  state.firstPick[pick.owner] ??= pick.overall;
  state.recent.push(p.group);
  if (state.recent.length > 8) state.recent.shift();
  state.next++;
  state.calls = [];
  const nr = state.picks[state.next]?.round;
  if (nr && nr !== state.round) { state.round = nr; state.tradesThisRound = 0; }
}

// Run AI picks until a user team is on the clock, an AI team calls a user team, or the draft ends.
export function advance(state, { stopAtUser = true, until = Infinity } = {}) {
  while (state.next < state.picks.length && state.next < until) {
    const k = state.next;
    mark(state);
    if (state.trades && state.marketChecked !== k) {
      state.marketChecked = k;
      tryMarket(state);
      if (stopAtUser && state.userTeams.size) {
        const calls = makeCalls(state);
        if (calls.length) { state.calls = calls; return 'call'; }
      }
    }
    const team = state.picks[state.next].owner;
    if (stopAtUser && state.userTeams.has(team)) return 'user';
    const i = aiChoose(state, team);
    if (i == null) break;
    makePick(state, i);
  }
  return state.next >= state.picks.length ? 'done' : 'paused';
}

// Your offer: give and get are lists of assets, each a current pick index (number) or a future pick
// { season, round, original, owner }. theirs: what the team has offered in these talks (offers.js). Returns { ok, decision, reason, counter } and
// makes the trade if accepted.
export function proposeTrade(state, user, give, get, theirs = [], note = 'your trade') {
  const said = { at: state.next, user, gives: give.map(x => label(state, x)), gets: get.map(x => label(state, x)),
    points: [give, get].map(list => list.reduce((s, x) => s + assetValue(state, '_market', x), 0)), counter: theirs.length > 0 };
  const res = evalOffer(state, user, give, get, theirs), ok = res.decision === 'accept';
  state.offerLog.push({ ...said, team: res.partner, answer: res.decision, reason: res.reason });
  if (ok) executeTrade(state, user, res.partner, give, get, note, { user: true });
  for (const c of state.calls) if (res.over && c.team === res.partner) answered(state, c, 'over');
  state.calls = state.calls.filter(c => callStillGood(state, c));
  return { ...res, ok };
}

export function evaluateOffer(state, user, give, get, theirs) {
  return evalOffer(state, user, give, get, theirs);
}

// Accept an incoming call: what the team has on the table, as it stands.
export function acceptCall(state, call) {
  if (!callStillGood(state, call)) { answered(state, call, 'expired'); return false; }
  const { give, get } = onTable(call);
  executeTrade(state, call.user, call.team, give, get, call.note, { user: true });
  dealDone(state, call, give, 'accepted');
  return true;
}

export function declineCall(state, call) { answered(state, call, 'declined'); }

// Your counter to a team that called you. Its answer is as to any offer of yours, but it stands by what it has offered, and a counter of its
// own is what lies on the table from then on. A deal ends the talks, and so does a team that has had enough.
export function counterCall(state, call, give, get) {
  const res = proposeTrade(state, call.user, give, get, offersOf(call), call.note);
  if (res.counter) call.counters = [...(call.counters ?? []), { ...res.counter, reason: res.reason }];
  if (res.ok) dealDone(state, call, give, 'countered');
  return res;
}

function answered(state, call, answer) {
  state.callLog.push({ ...call, answer });
  state.calls = state.calls.filter(c => c !== call);
}

// A team that moved up takes the player it called for. A deal also ends the other calls that need a pick in it.
function dealDone(state, call, give, answer) {
  if (call.target != null && give.includes(call.at)) state.picks[call.at].target = call.target;
  answered(state, call, answer);
  state.calls = state.calls.filter(c => callStillGood(state, c));
}

// Undrafted free agents: each team signs a few of the best left, by its own board and need.
export function udfaRush(state, perTeam = 3, top = 60) {
  const left = available(state).slice(0, top);
  const order = state.teamIds.slice().sort(() => state.r() - 0.5);
  const signed = [];
  const taken = new Set();
  for (let round = 0; round < perTeam; round++) {
    for (const t of order) {
      let best = null, bs = -Infinity;
      for (const i of left) {
        if (taken.has(i)) continue;
        const s = utility(state, t, i, 7, 1);
        if (s > bs) { bs = s; best = i; }
      }
      if (best != null) { taken.add(best); signed.push({ team: t, i: best }); }
    }
  }
  return signed;
}

// Rank of each declared player in this draft's class (board ranks include players who stayed in school).
export function classRanks(state) {
  const m = new Map();
  state.ordered.filter(i => state.declared[i]).forEach((i, k) => m.set(i, k + 1));
  return m;
}

// Class grade: the value of the players taken for this team (TUNING.grades) against the value of the picks spent, plus what the team won or lost in trades as a share of
// the picks it started with (`trades` and `held`, points on the chart of real trades, 2028 picks and veterans too), ranked against the
// other classes.
export function classGrades(state) {
  const rank = classRanks(state), worth = x => assetValue(state, '_market', x), sum = list => list.reduce((n, x) => n + worth(x), 0), G = TUNING.grades;
  const seen = i => state.P[i].talent + state.shared[i], league = new Map([...rank.keys()].sort((a, b) => seen(b) - seen(a)).map((i, k) => [i, k + 1]));
  const out = {};
  for (const t of state.teamIds) out[t] = { picks: [], surplus: 0, spent: 0, trades: 0, held: 0 };
  state.picks.forEach((p, k) => { out[p.owner].held += worth(k); });
  for (const t of state.tradeLog) {
    const net = sum(t.gotAssets) - sum(t.gaveAssets), now = sum(t.gotAssets.filter(isCurrent)) - sum(t.gaveAssets.filter(isCurrent));
    out[t.buyer].trades += net; out[t.seller].trades -= net;
    out[t.buyer].held -= now; out[t.seller].held += now;
  }
  const floor = 0.2 * sum([...state.picks.keys()]) / state.teamIds.length;      // a team that started with next to nothing
  for (const [k, p] of state.picks.entries()) {
    if (p.player == null) continue;
    const group = state.P[p.player].group, needs = needsNow(state, p.owner, k), at = needs.findIndex(n => n.g === group);
    const fit = at < 3 ? G.top : needs[at].x >= 0.7 ? 1 : group === 'QB' ? G.qb : G.small;
    const got = fit * (G.league * state.value(league.get(p.player)) + (1 - G.league) * state.value(rank.get(p.player))), cost = state.value(p.overall);
    const o = out[p.owner];
    o.picks.push(p);
    o.surplus += got - cost;
    o.spent += cost;
  }
  for (const o of Object.values(out)) o.score = (o.spent ? o.surplus / o.spent : 0) + o.trades / Math.max(o.held, floor);
  const scores = state.teamIds.map(t => out[t].score).sort((a, b) => a - b);
  const letter = x => {
    const q = scores.filter(s => s <= x).length / scores.length;
    return q > 0.9 ? 'A' : q > 0.75 ? 'B+' : q > 0.55 ? 'B' : q > 0.35 ? 'C+' : q > 0.15 ? 'C' : 'D';
  };
  for (const t of state.teamIds) out[t].grade = letter(out[t].score);
  return out;
}

// Why a team took a player: the parts of its score that stood out, in plain words.
export function explainPick(state, k) {
  const pick = state.picks[k];
  if (pick?.player == null) return [];
  const i = pick.player, team = pick.owner, P = state.P[i], T = state.T[team];
  const out = [];
  const had = state.picks.slice(0, k).some(p => p.owner === team && p.player != null && state.P[p.player].group === P.group);
  if (!had && needOf(state.C, T, P.group, pick.round) > 0.4) out.push(`need at ${P.group}`);
  if (state.shared[i] + state.own[team][i] > 0.8) out.push(P.said ? 'graded him above the place you gave him' : 'graded him above the public board');
  if (P.athletic > 1) out.push('elite testing');
  if (P.sb) out.push('Senior Bowl');
  if ((T.gmPos[P.group] ?? 0) > 0.1) out.push(`this GM drafts ${P.group}s early`);
  if (pick.target === i) out.push('traded up for him');
  return out;
}

// Many drafts: landing ranges per prospect and likely picks per team. A tally holds the plain counts, so a long run can go in parts, on
// several processor cores at once (ui/sims-run.js): addTally puts the parts together and summary reads the result.
export const newTally = players => ({ n: 0, players: Array.from({ length: players }, () => ({ entered: 0, picks: [], teams: {} })), firstPick: {}, trades: 0 });
export function runDrafts({ prospects, teams, chart, model, market, n = 200, seed = 7, allDeclare = false, trades = true, onProgress, tally = newTally(prospects.length) }) {
  const count = (o, k) => { o[k] = (o[k] ?? 0) + 1; };
  for (let s = 0; s < n; s++) {
    const st = newDraft({ prospects, teams, chart, model, market, seed: seed + s * 7919, allDeclare, trades });
    advance(st, { stopAtUser: false });
    tally.n++;
    tally.trades += st.tradeLog.filter(t => t.round === 1).length;
    st.declared.forEach((yes, i) => { if (yes) tally.players[i].entered++; });
    const seen = new Set();
    for (const p of st.picks) {
      if (p.player == null) continue;
      tally.players[p.player].picks.push(p.overall);
      count(tally.players[p.player].teams, p.owner);
      if (!seen.has(p.owner)) { seen.add(p.owner); count(tally.firstPick[p.owner] ??= {}, p.player); }
    }
    if (onProgress) onProgress(s + 1, n);
  }
  return tally;
}
export function addTally(to, part) {
  const add = (a, b) => { for (const [k, n] of Object.entries(b)) a[k] = (a[k] ?? 0) + n; };
  to.n += part.n;
  to.trades += part.trades;
  part.players.forEach((x, i) => { to.players[i].entered += x.entered; to.players[i].picks.push(...x.picks); add(to.players[i].teams, x.teams); });
  for (const [t, x] of Object.entries(part.firstPick)) add(to.firstPick[t] ??= {}, x);
  return to;
}
// went: [pick, how many drafts, pick, how many drafts, ...], for still-there.js.
export function summary(tally) {
  const players = tally.players.map((x, i) => {
    const sorted = x.picks.slice().sort((a, b) => a - b);
    const q = f => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))] : null;
    const went = [];
    for (const v of sorted) if (went.at(-2) === v) went[went.length - 1]++; else went.push(v, 1);
    return {
      i, entered: x.entered / tally.n, went, drafted: sorted.length / tally.n, mean: sorted.length ? sorted.reduce((a, b) => a + b, 0) / sorted.length : null,
      p10: q(0.1), p50: q(0.5), p90: q(0.9), r1: sorted.filter(v => v <= 32).length / tally.n,
      teams: Object.entries(x.teams).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, c]) => [t, c / tally.n]),
    };
  });
  return { n: tally.n, summary: players, firstPick: tally.firstPick, round1TradesPerDraft: tally.trades / tally.n };
}
export const simulate = opts => summary(runDrafts(opts));

export { GROUPS, bucketOf, futureValue, CLOCK };
