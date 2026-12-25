// Your own calls: what you know better than the data. A player enters the draft or stays in school, the league has him higher or lower than the
// public boards, and a team needs a position a lot, somewhat or hardly. They take the place of what the app worked out everywhere: draft room, simulations, pages, Excel files. Pure logic
// (tests/calls.test.js). store.js keeps them, ui/calls.js shows them.
//   calls = { enter: { player: { to: 'in' | 'out', on: day } }, place: { player: { no, on: day } }, needs: { TEAM: { GROUP: 'High' | 'Medium' | 'Low' } } }
//
//   applyCalls(D, calls)   puts them into D, without the ones that are gone. A report on a player from after your call counts more than it
//   mine(D)                -> { players: [p], places: [p], needs: [{ team, g, word }] }, the calls that count now. p.league: the place you gave him
//   plainNeeds(D, team)    needsOf() without your calls
//   callsText(D)           them in words, for the Excel files, or ''
import { NEED_FEATURES } from './ai/model.js';
import { needsOf } from './draft.js';

// Words for a need, by how many times as likely as an average team it makes the pick
export const NEED = [['High', 1.3], ['Medium', 0.9], ['Low', 0]];
export const needWord = x => NEED.find(([, from]) => x >= from)[0];

const MAY_STAY = /^(Underclassman|Senior who can play)/;
const was = new WeakMap();        // a player as the data has him

export const LAST_PLACE = 400;      // behind that nobody is drafted
export function applyCalls(D, { enter = {}, place = {}, needs = {} } = {}) {
  for (const p of D.prospects) {
    const no = place[p.id]?.no;
    if (Number.isInteger(no) && no >= 1 && no <= LAST_PLACE) Object.assign(p, { league: no, leagueOn: place[p.id].on }); else { delete p.league; delete p.leagueOn; }
    if (was.has(p)) { Object.assign(p, was.get(p)); was.delete(p); }
    const c = enter[p.id];
    if (!['in', 'out'].includes(c?.to) || p.decision?.date > c.on) continue;
    was.set(p, { p_declare: p.p_declare, decision: p.decision, flags: p.flags });
    Object.assign(p, { p_declare: c.to === 'in' ? 1 : 0, decision: { status: c.to, date: c.on, yours: true }, flags: (p.flags ?? []).filter(f => !MAY_STAY.test(f)) });
  }
  const teams = D.teams.teams, said = [];
  for (const t of Object.values(teams)) for (const x of Object.values(t.needs ?? {})) delete x.as;
  for (const [t, by] of Object.entries(needs)) for (const [g, word] of Object.entries(by ?? {})) if (teams[t]?.needs?.[g] && NEED.some(([w]) => w === word)) said.push([teams[t].needs[g], standIn(D, t, g, word)]);
  for (const [x, as] of said) x.as = as;
  const m = mine(D);
  D.calls = [...m.players.map(p => p.id + p.decision.status), ...m.places.map(p => `${p.id}@${p.league}`), ...m.needs.map(n => n.team + n.g + n.word)].join(' ');      // in the stamp of drafts and simulations
}

// The need of a real team stands in for your word: of the teams that need the position that much, the one in the middle. Without any, the nearest.
// The team keeps its own facts when they say it as clearly already, so that High never makes a need smaller and Low never a bigger one.
function standIn(D, team, g, word) {
  const all = Object.entries(D.teams.teams).filter(([, t]) => t.needs?.[g]).map(([t]) => [t, needsOf(D, t).find(n => n.g === g).x]).sort((a, b) => a[1] - b[1]);
  const from = NEED.find(([w]) => w === word)[1], fit = all.filter(([, x]) => needWord(x) === word), own = all.find(([t]) => t === team);
  const middle = fit.length ? fit[fit.length >> 1] : all.reduce((a, b) => (Math.abs(b[1] - from) < Math.abs(a[1] - from) ? b : a));
  const clear = word === 'High' ? own[1] >= middle[1] : word === 'Low' ? own[1] <= middle[1] : needWord(own[1]) === word;
  const x = D.teams.teams[(clear ? own : middle)[0]].needs[g];
  return { word, ...Object.fromEntries([...NEED_FEATURES, 'odds', 'recent1'].filter(k => k in x).map(k => [k, x[k]])) };
}

// A team's needs as the app has them, without your word on any
export function plainNeeds(D, t) {
  const team = D.teams.teams[t];
  return needsOf({ ...D, teams: { teams: { [t]: { ...team, needs: Object.fromEntries(Object.entries(team.needs ?? {}).map(([g, { as, ...x }]) => [g, x])) } } } }, t);
}

export const mine = D => ({
  players: D.prospects.filter(p => p.decision?.yours),
  places: D.prospects.filter(p => p.league != null),
  needs: Object.entries(D.teams.teams).flatMap(([team, t]) => Object.entries(t.needs ?? {}).filter(([, x]) => x.as).map(([g, x]) => ({ team, g, word: x.as.word }))),
});

export function callsText(D) {
  const m = mine(D), teams = m.needs.reduce((a, n) => a.set(n.team, [...(a.get(n.team) ?? []), n]), new Map());
  return [...m.players.map(p => `${p.name} ${p.decision.status === 'in' ? 'enters the draft' : 'stays in school'}.`),
    ...m.places.map(p => `${p.name}: the league has him around No. ${p.league}.`), ...[...teams].map(([t, list]) => `${D.teams.teams[t].name}: ${list.map(n => `${n.word.toLowerCase()} need at ${n.g}`).join(', ')}.`)].join(' ');
}
