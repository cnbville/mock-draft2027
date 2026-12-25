import test from 'node:test';
import assert from 'node:assert/strict';
import { record as player } from '../app/js/tracker.js';
import { place, address, squads, levelOf, newestOf, teamYears, units, record, teamSeason, before, after } from '../app/js/team-season.js';

const teams = { ncaa: { 1: { name: 'Ohio State', confs: [[2014, 'Big Ten', 2]] }, 2: { name: 'Montana', confs: [[2014, 'Big Sky', 0]] }, 3: { name: 'North Dakota State', confs: [[2014, 'Missouri Valley', 0], [2026, 'MWC', 1]] },
  4: { name: 'American', star: 1 }, 6: { name: 'Texas', confs: [[2014, 'Big 12', 2]] } },
nfl: { 9: { name: 'Seattle Seahawks', nick: 'Seahawks', confs: [[2006, 'NFC West', 0]] }, 8: { name: 'Denver Broncos', nick: 'Broncos', confs: [[2006, 'AFC West', 0]] } } };
const who = (id, name, pos, team, nfl, fbs, fcs, pro, draft, stops) => player([id, name, pos, team, nfl, fbs, fcs, pro, 500, 70, draft, null, stops], teams);
const people = [
  who(1, 'Al Pass', 'QB', 1, null, [2025, 2026], [], [], null),
  who(2, 'Bo Moved', 'WR', 6, null, [2024, 2025, 2026], [], [], null, [[[2024, 1], [2026, 6]], null]),
  who(3, 'Cy Rush', 'ED', 1, 9, [2023, 2024], [], [2025, 2026], 2025),
  who(4, 'Di Leg', 'K', 1, null, [2022, 2025], [], [], null),
  who(5, 'Ed Free', 'CB', 1, 8, [2024], [], [2025], null),
  who(6, 'Fi Trade', 'LB', 1, 8, [2021], [], [2025, 2026], 2022, [null, [[2025, 9], [2026, 9], [2026, 8]]]),
  who(10, 'Gi Foot', 'K', null, 8, [], [], [2025], 2020, [null, [[2025, 9], [2025, 8]]]),
  // enough others for a season to count: a handful of players is an all-star game
  ...Array.from({ length: 12 }, (_, i) => who(100 + i, `Back Up${i}`, 'T', 1, null, [2025], i < 11 ? [] : [2024], [], null)),
];
const groups = { off: { cols: [['grade'], ['snaps']], game: ['grade', 'snaps'] }, def: { cols: [['grade'], ['snaps'], ['rd_grade'], ['pr_grade'], ['pr_snaps']], game: ['grade', 'snaps'] }, pass: { cols: [['grade'], ['db']], game: ['grade'] },
  kick: { cols: [['grade'], ['fga']], game: ['grade'] } };
const T = { index: people, byId: new Map(people.map(p => [p.id, p])), meta: { teams, groups, seasons: [2026, 2025, 2024, 2023, 2022, 2021].flatMap(season => ['fbs', 'fcs', 'nfl'].map(lg => ({ lg, season }))) } };
const files = {
  // [week, team, opponent, at home, day, points, points against, [player, position, grade, snaps]]
  'nfl-2025/gm-off': [[1, 9, 8, 1, '2025-09-07', 24, 20, [[7, 'QB', 81, 60], [8, 'WR', 95, 12]]], [2, 9, 8, 0, '2025-09-14', 10, 10, [[7, 'QB', 55, 61]]], [28, 9, 8, 1, '2026-01-10', 30, 3, [[7, 'QB', 90, 50]]], [1, 8, 9, 0, '2025-09-07', 20, 24, [[70, 'QB', 60, 60]]]],
  'nfl-2025/gm-def': [[1, 9, 8, 1, '2025-09-07', 24, 20, [[3, 'ED', 77, 40], [6, 'LB', 60, 44]]], [2, 9, 8, 0, '2025-09-14', 10, 10, [[3, 'ED', 88, 41], [71, 'S', 99, 5]]]],
  // [player, team, position, games, ...]
  'nfl-2025/lb-off': [[7, 9, 'QB', 3, 80, 171], [8, 9, 'WR', 1, 70, 12], [70, 8, 'QB', 1, 60, 60]],
  'nfl-2025/lb-def': [[3, 9, 'ED', 2, 85, 81, 80, 90, 50], [6, 8, 'LB', 2, 60, 44, 60, null, 0], [80, 8, 'ED', 2, 70, 30, 70, 60, 20]],
  'nfl-2025/lb-pass': [[7, 9, 'QB', 3, 82, 100], [70, 8, 'QB', 1, 58, 30], [8, 9, 'WR', 1, 20, 1]],
  'nfl-2025/lb-kick': [[9, 9, 'K', 3, 75, 6], [10, 8, 'K', 5, 71, 9]],
};
globalThis.fetch = async path => { const f = /^local\/s\/(.*)\.json$/.exec(path)?.[1]; return { ok: f in files, json: async () => structuredClone(files[f]) }; };

test('the address of a team\'s season, both ways', () => {
  assert.deepEqual(place('fbs2026.194'), { lg: 'fbs', season: 2026, team: 194 });
  assert.equal(address({ lg: 'nfl', season: 2025, team: 9 }), 'nfl2025.9');
  for (const bad of ['', undefined, 'fbs2026', 'xfl2026.1', 'fbs2026.1x']) assert.equal(place(bad), null, String(bad));
});

test('links: the level a school played at that season, and the newest season of a name', () => {
  assert.deepEqual([levelOf(T, 'fbs', 2024, 1), levelOf(T, 'fcs', 2025, 1), levelOf(T, 'nfl', 2025, 9)], ['fbs', 'fbs', 'nfl'], 'where most of its players are');
  assert.deepEqual([levelOf(T, 'fbs', 2025, 2), levelOf(T, 'nfl', 2020, 9)], [null, null], 'nobody in the files');
  assert.equal(squads(T)['nfl2026.8'], 1, 'a player traded during the season counts for both teams');
  assert.deepEqual(newestOf(T, 'ncaa', 'ohio state'), { lg: 'fbs', season: 2025, team: 1 });
  assert.equal(newestOf(T, 'nfl', 'Seahawks'), null, 'three players are no season');
  assert.equal(newestOf(T, 'ncaa', 'American'), null, 'an all-star team');
  assert.equal(newestOf(T, 'ncaa', 'Nowhere'), null);
});

test('the seasons of a team: only those with more than a handful of players', () => {
  assert.deepEqual(teamYears(T, 'ncaa', 1), [{ lg: 'fbs', season: 2025 }]);
  assert.deepEqual(teamYears(T, 'ncaa', 6), []);
});

test('a unit is the average grade, each player counted by his plays, among the teams of that level', () => {
  const r = (team, v) => ({ team, v });
  const rows = { pass: [r(1, { grade: 80, db: 300 }), r(1, { grade: 50, db: 100 }), r(1, { grade: null, db: 50 }), r(6, { grade: 75, db: 400 }), r(2, { grade: 99, db: 400 }), r(3, { grade: 90, db: 4 })] };
  assert.deepEqual(units(rows, 1, t => t !== 2), [{ key: 'pass', value: 72.5, n: 2, of: 2 }], 'another level and a team with a few plays do not count');
  assert.deepEqual(units(rows, 9, () => true), []);
});

test('the record: ties, playoff games apart, games without a result left out', () => {
  assert.deepEqual(record([{ us: 24, them: 20 }, { us: 10, them: 10 }, { us: 3, them: 30 }, { us: null, them: null }, { us: 30, them: 3, post: true }]), { won: 1, lost: 1, tied: 1, post: [1, 0] });
  assert.equal(record([]).post, null);
});

test('a season: who played, on which side, who left during it, the games and their best players', async () => {
  const got = await teamSeason(T, { lg: 'nfl', season: 2025, team: 9 }), by = new Map(got.players.map(p => [p.id, p]));
  assert.deepEqual([...by.keys()].sort((a, b) => a - b), [3, 6, 7, 8, 9, 10]);
  assert.deepEqual([by.get(10).also, by.get(10).side], [8, 'kick'], 'a kicker has no line in the game files, the index knows both his teams');
  assert.deepEqual([by.get(7).side, by.get(3).side, by.get(9).side, by.get(9).grade], ['off', 'def', 'kick', 75]);
  assert.deepEqual([by.get(6).also, by.get(3).also], [8, null], 'he played a game here and ended the season in Denver');
  assert.deepEqual(got.games.map(g => [g.w, g.us, g.post]), [[1, 24, false], [2, 10, false], [28, 30, true]]);
  assert.deepEqual([got.games[0].best.off.id, got.games[1].best.def.id, got.games[2].best.def], [7, 3, null], 'at least 20 snaps');
  assert.deepEqual(got.record, { won: 1, lost: 0, tied: 1, post: [1, 0] });
  assert.deepEqual(got.units.map(u => [u.key, u.n, u.of]), [['pass', 1, 2], ['rd', 1, 2], ['pr', 1, 2]]);
  assert.equal(got.conf[1], 'NFC West');
});

test('where he came from', () => {
  const at = (id, lg, season, team) => before(T.byId.get(id), lg, season, team);
  assert.deepEqual(at(1, 'fbs', 2025, 1), ['first']);
  assert.deepEqual(at(1, 'fbs', 2026, 1), ['same']);
  assert.deepEqual(at(2, 'fbs', 2026, 6), ['team', 'fbs', 1, 2025]);
  assert.deepEqual(at(3, 'nfl', 2025, 9), ['team', 'fbs', 1], 'a rookie comes from his school');
  assert.deepEqual(at(5, 'nfl', 2025, 8), ['team', 'fbs', 1], 'an undrafted one too');
  assert.deepEqual(at(4, 'fbs', 2025, 1), ['back', 2022]);
});

test('where he went', () => {
  const at = (id, lg, season, team, pick) => after(T, T.byId.get(id), lg, season, team, pick), pick = { year: 2025, no: 12, team: 'SEA' };
  assert.deepEqual(at(1, 'fbs', 2025, 1), ['same']);
  assert.deepEqual(at(1, 'fbs', 2026, 1), ['open']);
  assert.deepEqual(at(2, 'fbs', 2025, 1), ['team', 'fbs', 6]);
  assert.deepEqual(at(3, 'fbs', 2024, 1, pick), ['draft', pick]);
  assert.deepEqual(at(3, 'fbs', 2023, 1, pick), ['same'], 'he stayed first');
  assert.deepEqual(at(5, 'fbs', 2024, 1, 'none'), ['undrafted', 8]);
  assert.deepEqual(at(5, 'nfl', 2025, 8), ['out']);
  assert.deepEqual(at(4, 'fbs', 2022, 1), ['later', 2025, 'fbs', 1]);
});
