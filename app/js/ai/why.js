// What went into a team's score for a player, split up so that a person can follow it. Pure logic, used by the export of a mock draft
// (../draft-export.js) and the sheet behind "Why" (../ui/why-sheet.js). The parts add up to the score the pick was made on.
import { features, SLOT_ROUND, slotOf, QB_THIRD } from './model.js';

// key, name, what it is. The last three are drawn at random, the others are the same in every draft.
export const PARTS = [
  ['board', 'Boards', 'His place on the public boards, or the one you gave him on his page. The biggest part. The first player on the boards has 0, everyone else is below that.'],
  ['model', 'Draft model', 'What his rank in the draft model changes, next to the boards. The sign was fitted on real drafts, so it can be a plus for a player the model likes less.'],
  ['offboard', 'Not on a board', 'What it costs him that no public board lists him, or only after the first 300 players of this draft.'],
  ['position', 'Position', 'How early teams take his position in this round, from real drafts.'],
  ['need', 'Need', 'How much the team needs his position: pay, age, expiring deals, snaps, depth, recent picks and, with PFF files, how good the starters are. For a quarterback: how the team\'s own one plays, his age and who it drafted behind him, from every draft since 2006.'],
  ['scheme', 'Scheme', 'How his size and speed fit what the team runs.'],
  ['gm', 'GM', 'What the team\'s draft lead tends to take: positions, testing, age, size, big schools, Senior Bowl players.'],
  ['player', 'The player', 'Testing, size, class, level, all-star games and reported injuries or trouble.'],
  ['now', 'So far', 'What happened in this draft: a run on his position, better players at his position still there, and what the team already took. In round 1 also that it has passed on a quarterback.'],
  ['wait', 'Can wait', 'Only when the team picks again within 24 picks: what it saves by waiting, if he would probably still be there. So the one who won\'t last goes first.'],
  ['league', 'League view', 'Random, drawn once per draft for each player: how all teams together see him compared with the boards.'],
  ['scouts', 'Own scouts', 'Random, drawn once per draft for each player and team: how this team sees him compared with the league.'],
  ['luck', 'The day', 'Random, drawn for every player at every pick: the call in the room.'],
];
export const RANDOM = new Set(['league', 'scouts', 'luck']);

// What spoke for one player next to another, the biggest difference first: [{ key, name, d, random }], d above 0 for the first one
export const against = (a, b) => PARTS.map(([key, name]) => ({ key, name, d: a[key] - b[key], random: RANDOM.has(key) })).filter(x => Math.abs(x.d) >= 0.05).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
// The first five of the team's list, and the player it took when he isn't one of them
export const shortList = (list, taken) => list.filter((x, n) => n < 5 || x.i === taken);

const KIND = { talent: 'board', new_gm_talent: 'board', model_gap: 'model', offboard: 'offboard', pos: 'position', need: 'need', recent1: 'need', qb: 'need', fit: 'scheme', gm: 'gm',
  taken: 'now', again: 'now', run: 'now', scarce: 'now' };

// The parts of utility(state, team, i, round, groupRank), by key, plus what the team saves by waiting (market.js) and the day's draw, when there was one.
export function parts(state, team, i, round, groupRank, wait = 0, luck = 0) {
  const P = state.P[i], C = state.C, out = Object.fromEntries(PARTS.map(([k]) => [k, 0]));
  const run = Math.min(4, state.recent.filter(g => g === P.group).length);
  const f = features(C, state.T[team], P, { round: SLOT_ROUND[slotOf(round)], overall: state.picks[state.next]?.overall, first: state.firstPick[team], taken: state.teamTaken[team][P.group] ?? 0, run, groupRank }, []);
  for (let n = 0; n < f.length; n += 2) out[KIND[C.names[f[n]].split('|')[0]] ?? 'player'] += C.w[f[n]] * f[n + 1];
  if (P.group === 'QB') out.now += QB_THIRD * Math.max(0, (state.teamTaken[team].QB ?? 0) - 1);      // a third one, which is no feature of the model
  out.wait = wait;
  out.league = state.shared[i];
  out.scouts = state.own[team][i];
  out.luck = luck;
  return out;
}
