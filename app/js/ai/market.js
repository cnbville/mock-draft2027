// Pick values, player values and the situational value of a pick, shared by the AI-to-AI market (trades.js) and
// your offers (offers.js), so both are judged the same way.
//
// The market chart is fitted to real draft-day trades 2011-2023 (pipeline/trade_history.py):
// V(p) = 1000 exp(-a (p - 1)^b), and a future pick is worth f x V(its likely slot). The first picks cost more than that: teams paid about 1.2
// times it for picks 1 to 5, so the chart starts steeper, x (1 + top exp(-(p - 1) / top_fade)). Each team's chart leans the
// way its GM has traded (steeper for GMs who pay like the old Jimmy Johnson chart, flatter for ones who pay like
// the newer charts). A player's value to a team is the market value of the pick his grade is worth to that team
// ("he's a top-10 player to us"). A pick's situational value is what the team expects to get with it: its top
// player if he lasts, else the next one, with the chance each is gone taken from the other teams' own boards.

import { needOf, topPull } from './model.js';

const DEFAULT_MARKET = { a: 0.079023, b: 0.784641, future_factor: 0.4671, top: 0.31, top_fade: 4 };

export function makeCharts(market, teams, value) {
  const mc = { ...DEFAULT_MARKET, ...(market?.market_chart ?? {}) };
  const make = steep => p => 1000 * Math.exp(-mc.a * steep * Math.pow(Math.max(1, p) - 1, mc.b)) * (1 + mc.top * Math.exp(-(Math.max(1, p) - 1) / mc.top_fade));
  const base = make(1);
  const per = { _market: { chart: base, future: mc.future_factor, margin: 0 } };
  for (const t of Object.keys(teams.teams)) {
    const pr = teams.teams[t].front_office?.profile ?? {};
    per[t] = { chart: make(1 + (pr.chart_tilt ?? 0)), future: mc.future_factor * (1 + (pr.future_tilt ?? 0)),
      margin: pr.trade_margin ?? 0 };
  }
  return { base, per, mc, value };
}

// The pick number a chart value is worth on the market chart (for plain reasons: "about pick 70's value").
export function pickOfValue(state, v) {
  const { base } = state.charts;
  let lo = 1, hi = 300;
  while (hi - lo > 0.01) { const mid = (lo + hi) / 2; if (base(mid) > v) lo = mid; else hi = mid; }
  return Math.round(lo);
}

export const isCurrent = a => typeof a === 'number';
export const isFuture = a => a != null && typeof a === 'object' && a.round != null && a.player == null;
export const isPlayer = a => a != null && typeof a === 'object' && a.player != null;

// Where a future pick will probably land: worse teams pick earlier (regressed toward the middle).
export function futureSlot(state, f) {
  const t = state.teams.teams[f.original];
  const wp = t?.standing?.win_pct ?? (t?.slot_mean != null ? 1 - (t.slot_mean - 1) / 31 : 0.5);
  const within = Math.max(1, Math.min(32, 16.5 + (0.5 - wp) * 31 * 0.6));
  return (f.round - 1) * 32 + within;
}

const chartOf = (state, team) => state.charts.per[team] ?? state.charts.per._market;

export function futureValue(state, team, f) {
  const c = chartOf(state, team);
  return c.future * c.chart(futureSlot(state, f));
}

export function pickValue(state, team, k) {
  return chartOf(state, team).chart(state.picks[k].overall);
}

export function assetValue(state, team, a) {
  if (isCurrent(a)) return pickValue(state, team, a);
  if (isPlayer(a)) return a.value ?? 0;
  return futureValue(state, team, a);
}

// A player's place on a team's current list, valued from the pick on the clock: its first choice now is worth
// this pick, its second the next pick, and so on. If every team saw the same board, every move would be a wash.
export function listValue(state, team, n) {
  return chartOf(state, team).chart(state.picks[state.next].overall + n);
}

// A team's trade board: every player in the class ranked by how it grades him, and a player's value in a trade
// talk is the market value of his place on that board ("he's 40th on our board, so he's worth pick 40 to us").
// The grade starts from the public board and adds the team's position values and the league's shared view of the
// player (what every team hears), then a share (trust) of its own view: needs, scheme fit, GM tastes, flags and
// its scouts' own read. Teams know their own reads are noisy, so they
// put only part of them on the line when they trade (trust is tuned so trade counts match real drafts). Ranks
// count the whole class, so a player who slides keeps his grade.
export function boardRank(state, team, i) {
  state._board ??= {};
  let r = state._board[team];
  if (!r) {
    const w = state.C.w, I = state.C.idx;
    // The team's round-1 view (cache slot 0): talent and position terms of rounds 1-2 plus round 1's own.
    const theta = Math.max(0.3, (w[I['talent|0']] || 1) + (w[I['talent|r1']] ?? 0));
    const trust = state.tuning.trust ?? 0.5;
    const ids = [];
    for (let n = 0; n < state.P.length; n++) if (state.declared[n]) ids.push(n);
    const sc = new Float64Array(state.P.length);
    for (const n of ids) {
      const P = state.P[n];
      const pos = (w[I[`pos|${P.group}|0`]] ?? 0) + (w[I[`pos|${P.group}|r1`]] ?? 0);
      // The league's shared view of a player (what every team hears) counts in full; the team's own read only in part.
      const own = state.baseFn(state, team, n, 0) - theta * P.talent - pos - state.shared[n];
      sc[n] = P.talent + (pos + state.shared[n] + trust * own) / theta;
    }
    ids.sort((x, y) => sc[y] - sc[x]);
    r = state._board[team] = new Int32Array(state.P.length).fill(state.P.length);
    ids.forEach((n, k) => { r[n] = k + 1; });
  }
  return r[i];
}

export function playerValue(state, team, i) {
  return chartOf(state, team).chart(boardRank(state, team, i));
}

// The players in play at this pick, and how each team ranks them (no day noise), for projections. cands: [{ i, gr, c }], c = his place in this
// list. place: player -> c, -1 for the rest. of(team): its own list, best first, [{ i, c, u }], worked out when somebody asks for it.
export function snapshot(state, top = 70) {
  const k = state.next;
  if (state._snap?.k === k) return state._snap;
  state._lists ??= {};
  const round = state.picks[k].round;
  const cands = [];
  const seen = {};
  for (const i of state.look) {
    if (!state.declared[i] || state.taken.has(i)) continue;
    const g = state.P[i].group;
    seen[g] = (seen[g] ?? 0) + 1;
    if (cands.length < top || seen[g] <= 2) cands.push({ i, gr: seen[g], c: cands.length });
    if (cands.length >= top + 30) break;
  }
  const place = new Int16Array(state.P.length).fill(-1), lists = {};
  for (const { i, c } of cands) place[i] = c;
  const of = t => {
    if (lists[t]) return lists[t];
    // From its last list, most of which still holds, so sorting is quick
    const u = state.utilitiesFn(state, t, cands, round), last = state._lists[t] ?? [], list = [], had = new Uint8Array(cands.length);
    for (const x of last) { const c = place[x.i]; if (c >= 0) { had[c] = 1; list.push({ i: x.i, c, u: u[c] }); } }
    for (const { i, c } of cands) if (!had[c]) list.push({ i, c, u: u[c] });
    return lists[t] = state._lists[t] = list.sort((a, b) => b.u - a.u);
  };
  state._snap = { k, round, cands, place, of };
  state._odds = null;
  return state._snap;
}

// Clears the cached projections after a trade or a change to a team's needs.
export function invalidate(state, teams = []) { state._snap = null; state._odds = null; for (const t of teams) if (state._board) delete state._board[t]; }

// Projects the next picks: each owner takes its best remaining player. `owners` can override who holds a pick,
// `forced` fixes a pick's player (a team that trades up takes its target). Returns { at: Map pick -> player, gone: Set }.
export function project(state, from, to, owners = {}, forced = {}) {
  const snap = snapshot(state);
  const gone = new Set();
  const at = new Map();
  for (let k = from; k < Math.min(to, state.picks.length); k++) {
    const team = owners[k] ?? state.picks[k].owner;
    let i = forced[k];
    const tg = state.picks[k].target;
    if (i == null && tg != null && !gone.has(tg) && !state.taken.has(tg)) i = tg;
    if (i == null) i = snap.of(team).find(x => !gone.has(x.i))?.i;
    if (i == null) continue;
    gone.add(i);
    at.set(k, i);
  }
  return { at, gone };
}

// How far ahead teams look when they weigh a trade: the trade window for this round.
export function horizon(state) {
  const r = state.picks[state.next]?.round ?? 7;
  return state.tuning.window[r - 1] ?? 32;
}

// How far apart the chances are when a team thinks ahead. It doesn't know what the others will do on the day, so for that no round is calmer.
const unsure = state => Math.max(0.05, state.scE);

// The chance each upcoming pick takes each candidate. A choice among utilities with Gumbel noise is a softmax, so
// each pick's odds come from its owner's own board and the day's noise. Players the base projection has gone
// earlier are left out. Stored as running log-survival per player (cum), so a "still there at pick j" chance is O(1).
export function odds(state) {
  const k = state.next;
  const snap = snapshot(state);
  if (state._odds?.k === k) return state._odds;
  const to = Math.min(state.picks.length, k + horizon(state) + 1);
  const N = snap.cands.length;
  const cum = new Float64Array((to - k + 1) * N);      // row m - k: summed log-survival of each candidate from pick k to pick m
  const p = new Float64Array(N);                       // this pick's odds
  const order = [], before = { ...state.firstPick };
  const gone = new Uint8Array(N);
  for (let m = k; m < to; m++) {
    const pk = state.picks[m];
    // Quarterbacks: the pull of the very top fades from pick to pick, and a team that has passed on them holds back (model.js, topPull).
    const fade = snap.round === 1 ? (pk.round === 1 ? topPull(state, pk.owner, pk.overall, before[pk.owner]) : 0) - topPull(state, pk.owner, state.picks[k].overall) : 0;
    before[pk.owner] ??= pk.overall;
    const tg = pk.target;
    let best = null;
    p.fill(0);
    if (tg != null && !gone[snap.place[tg]] && !state.taken.has(tg)) { best = tg; if (snap.place[tg] >= 0) p[snap.place[tg]] = 1; }
    else {
      const list = fade ? snap.of(pk.owner).map(x => (state.P[x.i].group === 'QB' ? { ...x, u: x.u + fade } : x)) : snap.of(pk.owner);
      let mx = -Infinity;
      for (const x of list) if (!gone[x.c] && x.u > mx) { mx = x.u; best = x.i; }
      const s = unsure(state);
      let z = 0;
      for (const x of list) if (!gone[x.c]) z += p[x.c] = Math.exp((x.u - mx) / s);
      for (let c = 0; c < N; c++) p[c] /= z;
    }
    const row = (m - k) * N;
    for (let c = 0; c < N; c++) cum[row + N + c] = p[c] ? cum[row + c] + Math.log(Math.max(1e-9, 1 - p[c])) : cum[row + c];
    order.push(best);
    if (best != null && snap.place[best] >= 0) gone[snap.place[best]] = 1;
  }
  state._odds = { k, to, cum, order };
  return state._odds;
}

// Chance player i is still on the board at pick `to`, counting the picks from `from` (pick indices).
export function survival(state, i, from, to) {
  const o = odds(state), { place, cands } = state._snap, c = place[i];
  if (c < 0) return 1;
  const f = Math.max(0, Math.min(o.to, from) - o.k), t = Math.max(0, Math.min(o.to, to) - o.k);
  return t <= f ? 1 : Math.exp(o.cum[t * cands.length + c] - o.cum[f * cands.length + c]);
}

// A team with another pick coming up soon weighs the two together: taking a player now costs it the chance of getting him then. So of two
// players it likes about the same, the one who won't last goes first. Nobody gambles on a quarterback, so he never waits: of the 27 teams
// that took one with one of two or more first-round picks since 1994, none passed on him with the first and took him before pick 18.
// list: [{ i, gr }], the players it looks at. Returns { player: what waiting saves, 0 or below }, or null when no pick is close.
export function waiting(state, team, list) {
  const k = state.next, { window, share } = state.plan;
  const j = nextPick(state, team, k);
  if (j == null || j - k > window || state.picks[k].round > 3) return null;
  const pk = state.picks[j];
  const s = unsure(state);
  // How likely each player is its choice at the next pick if it doesn't take him now, by its own list and by who will still be there.
  const u = state.utilitiesFn(state, team, list, pk.round, pk.overall);
  const top = Math.max(...u), group = {};
  let all = 0;
  const e = list.map(({ i }, n) => {
    const v = state.P[i].group === 'QB' ? 0 : survival(state, i, k + 1, j) * Math.exp((u[n] - top) / s);
    all += v;
    group[state.P[i].group] = (group[state.P[i].group] ?? 0) + v;
    return v;
  });
  const out = {};
  list.forEach(({ i }, n) => {
    const g = state.P[i].group, [each, once] = state.took[g][pk.round];
    const again = Math.exp((each + (state.teamTaken[team][g] ? 0 : once)) / s);    // it won't want another at his position as much
    out[i] = share * s * Math.log(Math.max(1e-4, 1 - (e[n] + (1 - Math.min(1, again)) * (group[g] - e[n])) / all));
  });
  return out;
}

// What a team expects to get with pick j, in its own chart units: its top player if he lasts, else the next,
// and so on. `from` is the first pick that could take its players (state.next, or later when a pick before is
// already spoken for); `skip` is a player it can't have (another team traded up for him).
export function expectAt(state, team, j, { from = state.next, skip = null, depth = 12 } = {}) {
  const snap = snapshot(state);
  const list = [];
  for (const x of snap.of(team)) { if (x.i !== skip) list.push(x); if (list.length > depth) break; }
  const places = listPlaces(list);
  let mass = 1, ev = 0, n = 0, top = null;
  for (const x of list) {
    if (n >= depth) break;
    const pv = state.tuning.valuation === 'board' ? playerValue(state, team, x.i) : listValue(state, team, places[n]);
    if (top == null) top = { i: x.i, u: x.u, pv };
    const s = j <= from ? 1 : survival(state, x.i, from, j);
    ev += mass * s * pv;
    mass *= 1 - s;
    n++;
    if (mass < 0.01) break;
  }
  const rest = listValue(state, team, (places[n] ?? n) + 1);
  return { ev: ev + mass * rest, top };
}

// How far down a team's list each player sits, in "places": the gaps between its choices measured against the
// typical gap on its own list. Players it grades about the same are one place apart; a player it grades far
// above the next one stands several places clear (a tier of his own).
export function listPlaces(list) {
  const gaps = [];
  for (let n = 1; n < list.length; n++) gaps.push(Math.max(0, list[n - 1].u - list[n].u));
  const typical = gaps.length ? gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] || 1e-6 : 1;
  const places = [0];
  for (let n = 1; n < list.length; n++) places.push(places[n - 1] + Math.min(8, gaps[n - 1] / typical));
  return places;
}

// The team moving down: what it needs in extras to give pick k and pick at j instead, when the buyer takes
// `target` at k. Chart gap times its margin, plus a share of how much more it loses in players than the chart says.
export function sellerAsk(state, s, k, j, target, extraMargin = 0) {
  const c = chartOf(state, s);
  const gap = c.chart(state.picks[k].overall) - c.chart(state.picks[j].overall);
  const now = expectAt(state, s, k);
  const later = expectAt(state, s, j, { from: k + 1, skip: target });
  const loss = now.ev - later.ev;
  const m = state.tuning.margin + c.margin + extraMargin;
  // A player it loves costs extra; a deep tier (it loses less than the chart says) makes it take a little less.
  const ask = gap * (1 + m) + state.tuning.attachment * Math.max(0, loss - gap) - state.tuning.eager * Math.max(0, gap - loss);
  return { ask, gap, loss, top: now.top };
}

// How much a QB-needy team leans toward a QB, from its need in round 1 (0 = no more than the average team, 1 = full).
export function qbWant(state, team) {
  return Math.max(0, Math.min(1, needOf(state.C, state.T[team], 'QB', 1)));
}

// How eager a team still is for one more pick in round 1 when its next one comes later (TUNING.trades.moreFirsts): by how many it has there in
// this draft, used or not. A move within round 1 doesn't count.
export function moreFirsts(state, team, k, j) {
  if (state.picks[k].round !== 1 || state.picks[j].round === 1) return 1;
  const has = state.picks.reduce((n, p) => n + (p.round === 1 && p.owner === team), 0);
  return state.tuning.moreFirsts.findLast(([n]) => has >= n)[1];
}

// The team moving up from j to k: the most it would pay in extras (its own chart units), and its target.
export function buyerMax(state, b, k, j) {
  const c = chartOf(state, b);
  const tr = state.tuning;
  const now = expectAt(state, b, k);
  if (!now.top) return null;
  const t = now.top;
  // Quick out: if its top player will very likely still be there, there's nothing to gain.
  const s1 = survival(state, t.i, k, j);
  const gap = c.chart(state.picks[k].overall) - c.chart(state.picks[j].overall);
  const isQB = state.P[t.i].group === 'QB';
  const lam = (isQB ? 1 + (tr.qbUrgency - 1) * qbWant(state, b) : 1) * (tr.overconfidence?.[state.picks[k].round - 1] ?? 1) * moreFirsts(state, b, k, j);
  if (lam * (1 - s1) * t.pv < gap * 0.9) return { max: 0, target: t.i, gain: 0, gap, risk: 1 - s1, isQB };
  const later = expectAt(state, b, j);
  const gain = Math.max(0, now.ev - later.ev);
  const cap = gap * tr.maxOverpay * (isQB ? lam : 1);
  return { max: Math.min(lam * gain, cap), target: t.i, gain, gap, isQB, risk: 1 - s1 };
}

// The picks a team still holds, from pick index `from` on.
export function picksOf(state, team, from = state.next) {
  const out = [];
  for (let k = from; k < state.picks.length; k++) {
    const p = state.picks[k];
    if (p.owner === team && p.player == null) out.push(k);
  }
  return out;
}

export function nextPick(state, team, after, skip = []) {
  for (let k = after + 1; k < state.picks.length; k++) {
    const p = state.picks[k];
    if (p.owner === team && p.player == null && !skip.includes(k)) return k;
  }
  return null;
}

// Finds extras from `payer` worth at least `need` to `payee` and at most `cap` to the payer, as close to `target`
// (default: `need`) as it can, with up to `max` assets. Teams deal in this year's picks first; 2028 picks come in only when this
// year's picks can't make it work (or when the payer's GM spends future picks freely, or `freeFuture`), and the team moving down
// hands back a later pick only when that is what makes it fit. Each extra pick also counts against a package
// (assetFuss, a share of the price), so simple deals win. `give` is how much either side gives a little (TUNING.trades.slack).
// `least` is how many extras there have to be: nobody moves down for nothing. One pick for one other pick is 2 of the 476 real trades without players since 2011.
export function findPackage(state, opts) {
  const { payer, payerAssets, payeeAssets = [] } = opts;
  const freeFuture = opts.freeFuture || (state.teams.teams[payer]?.front_office?.profile?.future_tilt ?? 0) < -0.1;
  const cur = payerAssets.filter(a => !isFuture(a));
  const tiers = freeFuture ? [[payerAssets, []], [payerAssets, payeeAssets]]
    : [[cur, []], [cur, payeeAssets], [payerAssets, []], [payerAssets, payeeAssets]];
  for (const [A, B] of tiers) {
    const r = searchPackage(state, { ...opts, payerAssets: A, payeeAssets: B });
    if (r) return r;
  }
  return null;
}

function searchPackage(state, { payer, payee, need, cap = Infinity, target = null, payerAssets, payeeAssets = [], max = 3, least = 0, backOnly = false, give = state.tuning.slack ?? 0, firm = false }) {
  const tr = state.tuning;
  const A = payerAssets.map(a => ({ a, toPayee: assetValue(state, payee, a), toPayer: assetValue(state, payer, a) }));
  const B = [null, ...payeeAssets.map(a => ({ a, toPayee: assetValue(state, payee, a), toPayer: assetValue(state, payer, a) }))];
  const scale = Math.max(1, Math.abs(need));
  const slack = give * scale;
  let best = null;
  const consider = set => {
    let vPayee = 0, vPayer = 0;
    for (const x of set) { vPayee += x.toPayee; vPayer += x.toPayer; }
    for (const g of B) {
      if (g && set.length === 0 && !backOnly) continue;
      const ee = vPayee - (g?.toPayee ?? 0), er = vPayer - (g?.toPayer ?? 0);
      // To get a deal done in minutes, either side gives a little (slack, a share of the price; tuned), unless the payer's cap is firm.
      if (ee < need - slack || er > cap + (firm ? 0 : slack)) continue;
      const score = Math.abs(ee - (target ?? need)) + scale * tr.assetFuss * (set.length + (g ? 1 : 0));
      if (!best || score < best.score) best = { score, extras: set.map(x => x.a), back: g ? [g.a] : [], toPayee: ee, toPayer: er };
    }
  };
  if (!least) consider([]);
  for (let x = 0; x < A.length; x++) {
    consider([A[x]]);
    if (max < 2) continue;
    for (let y = x + 1; y < A.length; y++) {
      consider([A[x], A[y]]);
      if (max < 3) continue;
      for (let z = y + 1; z < A.length; z++) consider([A[x], A[y], A[z]]);
    }
  }
  return best;
}

// The assets a team can add to a deal: its nearest later picks this year, its last few (small change) and its
// 2028 picks.
export function spareAssets(state, team, after, { current = 4, late = 3, future = 6, skip = [] } = {}) {
  const all = picksOf(state, team, after + 1).filter(k => !skip.includes(k));
  const cur = [...new Set([...all.slice(0, current), ...all.slice(-late)])];
  const fut = (state.future[team] ?? []).slice().sort((x, y) => x.round - y.round).slice(0, future);
  return [...cur, ...fut];
}

// What the team moving down can hand back to even out a deal: a few of its later picks this year.
export function giveBacks(state, team, after) {
  const all = picksOf(state, team, after + 1);
  return [...new Set([...all.slice(0, 3), ...all.slice(-3)])];
}

export function label(state, a) {
  if (isCurrent(a)) return `pick ${state.picks[a].overall}`;
  if (isPlayer(a)) return `${a.group} ${a.player}`;
  const ord = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th'][a.round] ?? `${a.round}th`;
  return `${a.season ?? state.year + 1} ${ord}${a.original && a.original !== a.owner ? ` (${a.original})` : ''}`;
}
