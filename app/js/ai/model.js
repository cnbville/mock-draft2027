// How an AI team rates a player at a pick. Pure logic, shared by the app, the backtest and the fitting script.
//
// A team's utility for player i at a pick is a weighted sum of features: talent (minus log board rank), position
// by round, the team's need facts for his group, scheme fit, the GM's own tastes, testing, level, all-star games
// and public flags, runs and scarcity. The weights are fitted on real drafts (tools/fit_pick_model.mjs, a
// conditional logit: each real pick is a choice among the players still available) and stored in
// app/data/ai_model.json. Every simulated draft adds noise in three layers: a league-wide view of each player
// (the NFL's board differs from the media's), each team's own view, and the day's call.

export const GROUPS = ['QB', 'RB', 'WR', 'TE', 'OT', 'IOL', 'EDGE', 'DT', 'LB', 'CB', 'S', 'K', 'P', 'LS'];
// What a roster says about a position, for every position but quarterback (pipeline/asof.py). level: how good the starters are, from the
// owner's PFF files, so only where those are.
export const NEED_FEATURES = ['pay', 'ped', 'snap', 'snap_prev', 'old', 'exp_now', 'exp_next', 'depth', 'open', 'invest', 'level'];
// A quarterback plays alone, so his team's need is one number per round: what his level, his age and the quarterbacks drafted lately did to
// a team's odds of taking one in every draft since 2006 (pipeline/quarterbacks.py). It counts as it is, so its weight should be near 1.
export const QB_ROUNDS = ['r1', 'r2', 'late'];
// The day the past drafts were last put right. Weights learned from them before that are wrong (four players were in them twice), so the app
// doesn't use them (stats.js).
export const LEARNED = '2026-12-25';
const qbRound = round => QB_ROUNDS[Math.min(round, 3) - 1];
// A second quarterback in the same draft, as a log of the odds: of the 91 teams that took one in round 1 since 1994, none took another before
// round 4 and 7 did after it, against 26% of the teams without one (computed; for rounds 1 and 2 as low as "never in 91" allows).
const QB_AGAIN = { r1: -5, r2: -5, late: -1.4 };
export const QB_THIRD = -4;        // and a third: no team has taken three since 2010, 7 took two (computed; estimated size)
export const BUCKETS = [[1, 2], [3, 4], [5, 7]];
export const bucketOf = round => (round <= 2 ? 0 : round <= 4 ? 1 : 2);
// Round 1 also gets its own talent and position terms on top of rounds 1-2 (the first round is where teams pay
// for premium positions and quarterbacks). Utility caches keep one slot per round 1, round 2, rounds 3-4, 5, 6-7.
export const slotOf = round => (round <= 2 ? round - 1 : round <= 4 ? 2 : round - 2);
export const SLOT_ROUND = [1, 2, 3, 5, 6, 7];

// Quarterbacks go at the very top far more often than late in round 1: in the six drafts the weights come from, 13 of the 30 picks from 1 to 5
// were quarterbacks and 2 of the 102 from 16 on. 1 at the first pick, 0 at the 32nd and after.
export const topOf = overall => Math.max(0, 1 - Math.log(overall ?? 32) / Math.log(32));
// It pulls as much as the team is looking for one, and in full from an average team on. Without that, teams took one at 2 or 3 in one draft of
// ten over a man they had just drafted or paid. Of the 56 teams since 2006 whose first pick was one of the first ten and whose quarterback cut
// the odds to a third or less, none took another in round 1, 22 of them in the first five (computed with pipeline/quarterbacks.py).
const looking = T => Math.min(1, Math.exp(T.qb.r1 ?? 0));
// That is for a team's first pick. With the next one it has already passed on every quarterback still there, and at the top that means it wants
// none of them: the 15 teams since 2006 that passed with their first pick and had another by 18 took none with it, where their need alone said
// 2.9. From 19 on it means nothing: 7 took one there, where their need said 5.1 (computed; the size is estimated). It takes a few picks in
// between: who picks twice in a row passes on nobody. first: the number of the team's first pick of this draft, once it has made it.
const QB_PASSED = -2.5;
const passedOf = (overall, first) => QB_PASSED * clip((20 - overall) / 4, 0, 1) * clip((overall - first - 1) / 4, 0, 1);
// What the top of round 1 does to a team's score for the quarterbacks: a pull before its first pick, a no after it.
export const topPull = (state, team, overall, first = state.firstPick[team]) => (first == null ? state.qbTop * looking(state.T[team]) * topOf(overall) : state.teamTaken[team].QB ? 0 : state.qbAgain * passedOf(overall, first));

// The feature list. Names are stable: ai_model.json stores weights by name.
export function featureNames() {
  const out = [];
  for (let b = 0; b < 3; b++) {
    out.push(`talent|${b}`, `offboard|${b}`, `taken|${b}`, `run|${b}`, `scarce|${b}`);
    for (const g of GROUPS) out.push(`pos|${g}|${b}`);
    for (const f of NEED_FEATURES) out.push(`need|${f}|${b}`);
  }
  for (const r of QB_ROUNDS) out.push(`qb|${r}`);
  for (const g of GROUPS) out.push(`again|${g}`);
  out.push('talent|r1', 'taken|r1');
  for (const g of GROUPS) out.push(`pos|${g}|r1`);
  out.push('pos|QB|top', 'recent1|r1');
  out.push('fit|dt_heavy34', 'fit|edge_light34', 'fit|ol_heavy_gap', 'fit|ol_ath_zone', 'fit|cb_speed_man',
    'fit|cb_height_man', 'fit|wr_speed_vertical');
  out.push('gm|pos', 'gm|ath', 'gm|p4', 'gm|senior', 'gm|size', 'gm|sb');
  out.push('ath', 'nocombine', 'senior', 'p4', 'fcs', 'sb', 'shrine', 'flag_med', 'flag_char', 'model_gap',
    'variance', 'size', 'hot_senior', 'new_gm_talent');
  return out;
}

const clip = (x, a, b) => Math.max(a, Math.min(b, x));
// Inverse of the standard normal CDF (Acklam), for turning test percentiles into z-scores.
export function probit(p) {
  p = clip(p, 0.001, 0.999);
  const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924];
  const b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857];
  const c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878];
  const d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
  const q = p < 0.02425 ? Math.sqrt(-2 * Math.log(p)) : p > 0.97575 ? Math.sqrt(-2 * Math.log(1 - p)) : null;
  if (q != null) {
    const x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    return p < 0.5 ? x : -x;
  }
  const r = p - 0.5, s = r * r;
  return (((((a[0] * s + a[1]) * s + a[2]) * s + a[3]) * s + a[4]) * s + a[5]) * r / (((((b[0] * s + b[1]) * s + b[2]) * s + b[3]) * s + b[4]) * s + 1);
}

// The weights come from public boards of 300 names, all of them players who had entered. A longer list says more, so behind its first 300 (of
// the players in this draft) a player loses a little at once and more with every place, in the early rounds far more than in the last ones:
// `offboard`, by slot (above), 1 = on no board at all. Set so that as many picks come from there as in the drafts of 2020 and 2023 to 2026:
// 28 a draft, 20 of them after pick 200, 7 from 151 to 200, 1 before that (computed; the shape is estimated).
// Boards list more late quarterbacks than teams want: of the 11 from 251 to 300 one was drafted, against 36% of the others (computed). So for
// them it starts at 250, with a bigger step.
export const BOARD = 300, DEEP = { step: 0.3, places: 273, round: [6, 6, 4.5, 1.2, 0.5, 0.2], QB: { from: 250, step: 0.9 } };
const lastOf = g => DEEP[g]?.from ?? BOARD;
const deep = (g, place) => DEEP.round.map(x => x * ((DEEP[g]?.step ?? DEEP.step) + (place - lastOf(g)) / DEEP.places));
// When all public boards are short (150 names in the fall), a player they don't reach (guess) was passed over by a list half as long: half of
// the term for that. With the boards of 2020 and 2023 to 2026 cut to 150 names, test drafts then take players from each part of the list
// about as often as teams did (docs/ai-design.md). Long boards leave out most kickers, punters and long snappers too, so those have their own
// numbers: four or five go in a test draft, one in two drafts before round 5, as in real ones. A past draft has no guess at all, only on the
// board or not.
export const SPECIALIST = [0.8, 0.8, 0.2, 0.3, 0.3, 0.3];
const SHORT_BOARD = 0.5, SPECIALISTS = new Set(['K', 'P', 'LS']), flat = x => SLOT_ROUND.map(() => x);
const offboard = (p, listed, rank) => !listed && p.guess == null ? flat(1) : SPECIALISTS.has(p.group) ? SPECIALIST : p.guess ? flat(SHORT_BOARD) : deep(p.group, rank);

// Per-player facts that don't depend on the team. `rank` is his place on the public boards, or for a player off the board the place his
// model value is worth. place: the same among the players who are in this draft (draft.js), without the ones who stay in college. more: how
// many more of the listed ones are in it than expected.
// The live app keeps these facts in an "ai" block (its own fields are for the page); past drafts have them flat.
export function playerFacts(q, opts = {}) {
  const p = q.ai ? { ...q, ...q.ai } : q;
  const said = p.league != null, listed = said || p.consensus_rank != null, place = opts.place ?? p.league ?? p.consensus_rank;      // league: the owner's own word on him (calls.js)
  const onBoard = listed && place <= (said || p.guess == null ? BOARD : lastOf(p.group));
  const rank = listed ? place : Math.max(1, (p.model_rank ?? 400) + (opts.more ?? 0));
  const t = p.tests ?? {};
  const speed = t.forty != null ? probit(t.forty) : 0;
  const athletic = p.athletic != null ? probit(p.athletic) : 0;
  const hz = p.height_z ?? 0, wz = p.weight_z ?? 0;
  const sev = type => (p.flags ?? []).filter(f => f.type === type).reduce((m, f) => Math.max(m, f.severity), 0);
  const modelGap = onBoard && !said && p.model_rank != null ? clip(Math.log(place / p.model_rank), -2.5, 2.5) : 0;
  return {
    group: p.group, gi: GROUPS.indexOf(p.group), rank, talent: -Math.log(rank),
    offboard: onBoard ? null : offboard(p, listed, rank), guess: !onBoard && p.guess ? 1 : 0, said: said ? 1 : 0,
    speed, athletic, hz, wz, size: (hz + wz) / 2,
    nocombine: opts.combineDone && p.combine_invite === false ? 1 : 0,
    senior: p.senior ? 1 : 0, p4: p.p4 ? 1 : 0, fcs: p.fcs ? 1 : 0,
    sb: p.senior_bowl ? 1 : 0, shrine: p.shrine ? 1 : 0,
    flagMed: sev('medical'), flagChar: Math.max(sev('character'), sev('off_field')),
    // Board disagreement on the scale of Arif Hasan's variance column (mean about 90, sd about 15).
    modelGap, variance: p.variance != null ? clip((p.variance - 90) / 15, -2, 3) : 0,
  };
}

// Per-team facts: standardised need facts per group, QB situation, scheme, the GM's tastes and situation.
export function teamFacts(team, model) {
  const nm = model.needs ?? {}, at = g => team.needs?.[g]?.as ?? team.needs?.[g];      // as: the owner's own word on it (calls.js)
  const need = {};
  for (const g of GROUPS) {
    const x = g === 'QB' ? null : at(g);
    need[g] = NEED_FEATURES.map(f => {
      if (!x || x[f] == null) return 0;
      const mu = nm.mean?.[g]?.[f] ?? 0, sd = nm.sd?.[f] ?? 1;
      return clip((x[f] - mu) / (sd || 1), -4, 4);
    });
  }
  const sc = team.scheme ?? {};
  const fo = team.front_office ?? {};
  const pr = fo.profile ?? {};
  const st = team.standing ?? {};
  const hot = fo.new_hc ? 0 : clip(((0.45 - (st.win_pct ?? 0.5)) + (0.45 - (st.win_pct_prev ?? 0.5))) * 2, 0, 1);
  return {
    abbr: team.abbr, need, qb: { ...at('QB')?.odds },
    // A round 1 pick of its own at the position in the last two drafts: only counts in round 1
    recent1: Object.fromEntries(GROUPS.map(g => [g, at(g)?.recent1 ?? 0])),
    front34: sc.front === '34' ? 1 : 0,
    gap: sc.run_scheme === 'gap_power' ? 1 : 0,
    zone: sc.run_scheme === 'outside_zone' || sc.run_scheme === 'inside_zone_duo' || sc.off_family === 'shanahan_wcoast' ? 1 : 0,
    manZ: sc.man_share != null ? clip((sc.man_share - 0.4) / 0.1, -3, 3) : 0,
    vertical: sc.off_family === 'air_coryell_vertical' ? 1 : 0,
    gmPos: pr.pos_tilt ?? {}, gmAth: pr.ath_tilt ?? 0, gmP4: pr.p4_tilt ?? 0, gmSenior: pr.senior_tilt ?? 0,
    gmSize: pr.size_tilt ?? {}, gmSb: pr.sb_tilt ?? 0, newGm: fo.new_gm ? 1 : 0, hot,
  };
}

// Index of each feature name, and the weight vector in that order. at: the indexes features() asks for thousands of times a draft, by bucket
// and by the place of the group in GROUPS.
export function compile(model) {
  const names = featureNames();
  const idx = Object.fromEntries(names.map((n, i) => [n, i]));
  const w = new Float64Array(names.length);
  for (const [n, v] of Object.entries(model.weights ?? {})) if (n in idx) w[idx[n]] = v;
  const by = f => BUCKETS.map((_, b) => idx[`${f}|${b}`]);
  const at = { talent: by('talent'), offboard: by('offboard'), taken: by('taken'), run: by('run'), scarce: by('scarce'), talent1: idx['talent|r1'], taken1: idx['taken|r1'],
    need: NEED_FEATURES.map(f => by(`need|${f}`)), pos: GROUPS.map(g => by(`pos|${g}`)), pos1: GROUPS.map(g => idx[`pos|${g}|r1`]), again: GROUPS.map(g => idx[`again|${g}`]) };
  return { names, idx, w, at };
}

// Sparse feature vector for team T and player facts P at a pick. `dyn` holds the pick's situation:
// round, the pick's number (overall) and that of the team's first one, once made (first), how many players of this group the team already took, the run (players of this group in the last 8
// picks) and his rank within his group among the players still available.
export function features(C, T, P, dyn, out = []) {
  out.length = 0;
  const b = bucketOf(dyn.round);
  const I = C.idx, A = C.at;
  const g = P.group, n = P.gi;
  const put = (at, v) => { if (v) out.push(at, v); };
  const push = (name, v) => { if (v) out.push(I[name], v); };
  put(A.talent[b], P.talent);
  if (P.offboard) put(A.offboard[b], P.offboard[slotOf(dyn.round)]);
  if (g !== 'QB') put(A.taken[b], dyn.taken);
  if (dyn.taken) put(A.again[n], g === 'QB' ? QB_AGAIN[qbRound(dyn.round)] : 1);
  put(A.run[b], dyn.run);
  put(A.scarce[b], Math.log(dyn.groupRank));
  out.push(A.pos[n][b], 1);
  if (dyn.round === 1) {
    put(A.talent1, P.talent);
    out.push(A.pos1[n], 1);
    if (g !== 'QB') put(A.taken1, dyn.taken);
    else if (dyn.first == null) push('pos|QB|top', looking(T) * topOf(dyn.overall));
    else if (!dyn.taken) put(A.again[n], passedOf(dyn.overall, dyn.first));
  }
  if (dyn.round === 1) push('recent1|r1', T.recent1[g]);
  if (g === 'QB') push(`qb|${qbRound(dyn.round)}`, T.qb[qbRound(dyn.round)]);
  const nd = T.need[g];
  if (nd) for (let f = 0; f < NEED_FEATURES.length; f++) if (nd[f]) out.push(A.need[f][b], nd[f]);
  if (g === 'DT') push('fit|dt_heavy34', T.front34 * P.wz);
  if (g === 'EDGE') push('fit|edge_light34', -T.front34 * P.wz);
  if (g === 'OT' || g === 'IOL') { push('fit|ol_heavy_gap', T.gap * P.wz); push('fit|ol_ath_zone', T.zone * P.athletic); }
  if (g === 'CB') { push('fit|cb_speed_man', T.manZ * P.speed); push('fit|cb_height_man', T.manZ * P.hz); }
  if (g === 'WR') push('fit|wr_speed_vertical', T.vertical * P.speed);
  push('gm|pos', T.gmPos[g] ?? 0);
  push('gm|ath', T.gmAth * P.athletic);
  push('gm|p4', T.gmP4 * P.p4);
  push('gm|senior', T.gmSenior * P.senior);
  push('gm|size', (T.gmSize[g] ?? 0) * P.size);
  push('gm|sb', T.gmSb * P.sb);
  push('ath', P.athletic);
  push('nocombine', P.nocombine);
  push('senior', P.senior);
  push('p4', P.p4);
  push('fcs', P.fcs);
  push('sb', P.sb);
  push('shrine', P.shrine);
  push('flag_med', P.flagMed);
  push('flag_char', P.flagChar);
  push('model_gap', P.modelGap);
  push('variance', P.variance);
  push('size', P.size);
  push('hot_senior', T.hot * P.senior);
  push('new_gm_talent', T.newGm * P.talent);
  return out;
}

// What the team's roster does to its odds of taking this position in this round, as a log: 0 is an average need, +0.7 doubles the odds.
export function needOf(C, T, g, round) {
  if (g === 'QB') return (C.w[C.idx[`qb|${qbRound(round)}`]] ?? 0) * (T.qb[qbRound(round)] ?? 0);
  const b = bucketOf(round), lately = round === 1 ? C.w[C.idx['recent1|r1']] * T.recent1[g] : 0;
  return (T.need[g] ?? []).reduce((s, v, n) => s + C.w[C.idx[`need|${NEED_FEATURES[n]}|${b}`]] * v, lately);
}

// What the players a team already took at a position in this draft do to its score for another one there: [for each of them, once].
export function tookTerms(C, g, round) {
  const w = name => C.w[C.idx[name]] ?? 0;
  return g === 'QB' ? [QB_THIRD, w('again|QB') * QB_AGAIN[qbRound(round)] - QB_THIRD] : [w(`taken|${bucketOf(round)}`) + (round === 1 ? w('taken|r1') : 0), w(`again|${g}`)];
}

// A team's needs in rounds 1 and 2, biggest first: [{ g, x }]. x: how many times as likely as an average team its roster makes it to take the
// position there (1 is average, 2 twice as likely). taken: what it already took in this draft, { group: count }. Kickers, punters and long
// snappers come last, because hardly anyone spends an early pick on one. The screens and the export show this, so they agree with the AI.
const SPECIAL = ['K', 'P', 'LS'];
export function teamNeeds(C, T, taken = {}) {
  const took = g => { const [each, once] = tookTerms(C, g, 1); return taken[g] ? each * taken[g] + once : 0; };
  return GROUPS.map(g => ({ g, x: Math.exp((needOf(C, T, g, 1) + needOf(C, T, g, 2)) / 2 + took(g)) }))
    .sort((a, b) => SPECIAL.includes(a.g) - SPECIAL.includes(b.g) || b.x - a.x);
}

export function dot(w, f) {
  let s = 0;
  for (let k = 0; k < f.length; k += 2) s += w[f[k]] * f[k + 1];
  return s;
}
