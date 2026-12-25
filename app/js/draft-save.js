// A mock draft you can leave and come back to. Pure logic (tests/draft-save.test.js); drafts.js keeps the result on this computer.
//
//   pack(S, D, more)          -> plain data: everything that changes during a draft, players by their id
//   packReason(S, D, k)       -> what the team weighed at pick k, as text (for the export), or null
//   unpack(D, saved, reasons) -> { S, D, changed, gone }: the live draft again, and the class to show it with
//   backTo(saved, k)          -> the same draft when your pick k came on the clock, with nothing after it, or null when it wasn't yours
//
// What doesn't change during a draft (the facts about players and teams, every team's view of a player) is drawn again from the seed. So with
// the same class a draft goes on exactly as it would have. A newer class has other ranks, and the rest of the draft uses those (changed). A
// player who was picked and has left the class since (gone, by name) comes back from the copy the draft kept of him.

import { newDraft, movedNeeds } from './draft.js';

const VERSION = 1;
// The class a draft was made with. The same stamp means the same players, ranks and teams, and the same calls of yours (calls.js).
export const classStamp = D => [D.class_built ?? '', D.meta?.built ?? '', D.prospects.length, ...(D.calls ? [D.calls] : [])].join(' ');
// What a picked player's row needs. His seasons, traits and look-alikes stay out: they are most of the size.
const HEAVY = new Set(['seasons', 'traits', 'comps', 'board_ranks', 'flags']);
const light = p => Object.fromEntries(Object.entries(p).filter(([k]) => !HEAVY.has(k)));

export function pack(S, D, more = {}) {
  const id = i => (i == null ? null : D.prospects[i].id);
  const call = c => (c.target == null ? { ...c } : { ...c, target: id(c.target) });
  return {
    version: VERSION, stamp: S.stamp ?? classStamp(D), seed: S.seed, year: S.year, teams: S.userTeamsAtStart ?? [], now: [...S.userTeams],
    trades: S.trades, next: S.next, round: S.round, random: S.r.at(), tradesThisRound: S.tradesThisRound, checked: S.marketChecked ?? null,
    picks: S.picks.map(p => ({ ...p, player: id(p.player), target: id(p.target) })), future: S.future, recent: [...S.recent],
    tradeLog: S.tradeLog.map(call), calls: S.calls.map(call), callLog: S.callLog.map(call), offerLog: S.offerLog, calledAt: [...(S.calledAt ?? [])],
    firm: S.firm, clock: S.clock, moved: [...(S.vetsMoved ?? [])],
    needs: movedNeeds(S), marks: S.marks,
    udfa: S.udfa?.map(u => ({ ...u, i: id(u.i) })) ?? null,
    players: [...new Set([...S.picks.map(p => p.player), ...(S.udfa ?? []).map(u => u.i)])].filter(i => i != null).map(i => light(D.prospects[i])),
    ...more,
  };
}

const short = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(5) : v);
export function packReason(S, D, k) {
  const x = S.record?.[k];
  return x ? JSON.stringify({ ...x, list: x.list.map(o => ({ ...o, i: D.prospects[o.i].id })) }, short) : null;
}

// Your picks as they came on the clock are in `marks`, also the ones you then traded away and the ones the AI made for you.
export function backTo(saved, k) {
  const m = saved.marks?.find(x => x.k === k);
  if (!m) return null;
  return {
    ...saved, now: saved.teams, next: k, round: saved.picks[k].round, random: m.random, tradesThisRound: m.tradesThisRound, checked: m.checked, recent: m.recent,
    picks: saved.picks.map(({ how, ...p }, n) => (n < k ? { ...p, how, owner: m.owners[n] } : { ...p, player: null, target: null, owner: m.owners[n] })),
    future: m.future, tradeLog: saved.tradeLog.slice(0, m.trades), calls: [], callLog: saved.callLog.slice(0, m.calls), offerLog: saved.offerLog.slice(0, m.offers),
    calledAt: saved.calledAt.filter(x => x < k), firm: m.firm, clock: { pick: -1, used: 0 }, moved: m.moved, needs: m.needs, udfa: null,
    marks: saved.marks.filter(x => x.k < k),
  };
}

export function unpack(D0, saved, reasons = []) {
  if (saved?.version !== VERSION) return null;
  const known = new Set(D0.prospects.map(p => p.id)), left = saved.players.filter(p => !known.has(p.id));
  const D = left.length ? { ...D0, prospects: [...D0.prospects, ...left.map(p => ({ ...p, seasons: [], traits: [], comps: [], board_ranks: {}, flags: [], left: true }))] } : D0;
  const S = newDraft({ prospects: D.prospects, teams: D.teams, chart: D.value_chart, model: D.ai_model, market: D.trade_market,
    userTeams: saved.now, allDeclare: !!saved.opts?.allDeclare, trades: saved.trades, seed: saved.seed, year: saved.year, record: true });
  const index = new Map(D.prospects.map((p, i) => [p.id, i])), at = id => (id == null ? null : index.get(id) ?? null);
  const call = c => (c.target == null ? { ...c } : { ...c, target: at(c.target) });
  Object.assign(S, {
    stamp: classStamp(D0), seed: saved.seed, userTeamsAtStart: saved.teams, next: saved.next, round: saved.round, tradesThisRound: saved.tradesThisRound, marketChecked: saved.checked ?? undefined,
    picks: saved.picks.map(p => ({ ...p, player: at(p.player), target: at(p.target) })), future: structuredClone(saved.future), recent: [...saved.recent],
    tradeLog: saved.tradeLog.map(call), calls: saved.calls.map(call), callLog: saved.callLog.map(call), offerLog: [...saved.offerLog],
    calledAt: new Set(saved.calledAt), firm: structuredClone(saved.firm), clock: { ...saved.clock }, vetsMoved: new Set(saved.moved),
    mine: new Set(saved.teams), marks: [...(saved.marks ?? [])],
  });
  if (saved.udfa) S.udfa = saved.udfa.map(u => ({ ...u, i: at(u.i) }));
  S.picks.forEach((p, k) => {
    if (p.player == null) return;
    const g = S.P[p.player].group, had = S.teamTaken[p.owner];
    S.taken.set(p.player, k);
    S.declared[p.player] = true;
    had[g] = (had[g] ?? 0) + 1;
    S.firstPick[p.owner] ??= p.overall;
  });
  for (const [t, x] of Object.entries(saved.needs)) {
    if (!S.T[t]) continue;
    for (const [g, list] of Object.entries(x.need)) if (S.T[t].need[g]?.length === list.length) S.T[t].need[g] = [...list];
    S.T[t].qb = { ...x.qb };
  }
  S.record = reasons.slice(0, saved.next).map(text => {
    if (!text) return null;
    const x = JSON.parse(text);
    return { ...x, list: x.list.map(o => ({ ...o, i: at(o.i) })).filter(o => o.i != null) };
  });
  S.r.set(saved.random);
  return { S, D, changed: saved.stamp !== classStamp(D0), gone: left.map(p => p.name) };
}
