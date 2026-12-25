// Games to watch: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseSchedule, toCome, field, nextGame, sitsOut, isOn, refreshCollege } from '../app/js/college-games.js';
import { watchFile } from '../app/js/class-export.js';
import { workbook } from '../app/js/xlsx.js';

const load = n => JSON.parse(fs.readFileSync(new URL(`../app/data/${n}.json`, import.meta.url)));
const HEAD = '"game_id","season","week","season_type","start_date","start_time_tbd","completed","neutral_site","venue","home_team","home_points","away_team","away_points","notes"';
const line = (type, at, home, away, notes, { tbd = 'FALSE', done = 'FALSE', neutral = 'TRUE' } = {}) => `1,2026, 1,"${type}","${at}",${tbd},${done},${neutral},"Some, Stadium","${home}",NA,"${away}",NA,${notes ? `"${notes}"` : 'NA'}`;
const text = [HEAD, line('regular', '2026-12-05T17:00:00.000Z', 'Army', 'Navy', '', { done: 'TRUE' }),
  line('postseason', '2027-01-02T01:00:00.000Z', 'Wake Forest', 'Texas', 'College Football Playoff Quarterfinal at the Rose Bowl Presented by Prudential'),
  line('postseason', '2026-12-26T17:00:00.000Z', 'Northwestern', 'Virginia', 'Bad Boy Mowers Pinstripe Bowl'),
  line('postseason', '2027-01-09T00:30:00.000Z', 'Georgia', 'Texas', 'College Football Playoff Semifinal at the Allstate Sugar Bowl', { tbd: 'TRUE' }),
  line('postseason', '2027-01-19T00:30:00.000Z', 'Ohio State', 'Iowa', 'College Football Playoff National Championship'), ''].join('\r\n');
const D = () => ({ prospects: [{ id: 1, name: 'A', school: 'Texas', group: 'EDGE', board_rank: 2, invite: 'senior_bowl' }, { id: 2, name: 'B', school: 'Texas', group: 'QB', board_rank: 36 }, { id: 3, name: 'C', school: 'Virginia', group: 'OT', board_rank: 174 },
  { id: 4, name: 'D', school: 'Alabama', group: 'WR', board_rank: 11, invite: 'shrine' }],
  college_games: { season: 2026, built: '2026-12-25', games: parseSchedule(text), out: { 1: ['out', 'Skips it to prepare for the draft', 'Covers', '2026-12-24'], 2: ['maybe', 'On the injury report', 'Covers', '2026-12-24'] },
    stars: [{ game: 'senior_bowl', day: '2027-01-30', at: null, where: 'Mobile' }, { game: 'shrine', day: '2027-02-04', at: '2027-02-05T00:00Z', where: 'Arlington' }] } });
const now = Date.parse('2026-12-25T03:00Z');

test('the schedule file: quoted commas, names without the sponsor line, playoff rounds', () => {
  const g = parseSchedule(text);
  assert.equal(g.length, 5);
  assert.deepEqual([g[1].name, g[1].round, g[1].where, g[1].at, g[1].neutral, g[1].done], ['Rose Bowl', 'Playoff quarterfinal', 'Some, Stadium', '2027-01-02T01:00Z', true, false]);
  assert.deepEqual([g[2].name, g[2].round, g[3].name, g[3].round, g[3].tbd], ['Bad Boy Mowers Pinstripe Bowl', '', 'Allstate Sugar Bowl', 'Playoff semifinal', true]);
  assert.deepEqual([g[4].name, g[4].round, g[0].name, g[0].done], ['National Championship', 'Playoff', '', true]);
  assert.throws(() => parseSchedule('a,b\n1,2'), /no season_type/);
});
test('games still to come, by kick-off; a game is over after four and a half hours; in the season one week', () => {
  const g = parseSchedule(text);
  assert.deepEqual(toCome(g, now).map(x => x.home), ['Northwestern', 'Wake Forest', 'Georgia', 'Ohio State']);
  assert.equal(toCome(g, Date.parse('2026-12-26T21:00Z'))[0].home, 'Northwestern');
  assert.ok(isOn(g[2], Date.parse('2026-12-26T18:00Z')) && !isOn(g[2], now));
  assert.equal(toCome(g, Date.parse('2026-12-26T22:00Z'))[0].home, 'Wake Forest');
  const season = ['2026-09-05', '2026-09-07', '2026-09-12', '2026-09-19'].map(d => ({ at: `${d}T17:00Z`, home: d, done: false, bowl: false }));
  assert.deepEqual(toCome(season, Date.parse('2026-09-01T00:00Z')).map(x => x.home), ['2026-09-05', '2026-09-07', '2026-09-12']);
});
test('both sides with the class in board order, who sits out, and the all-star games', () => {
  const d = D(), { games, stars } = field(d, now);
  assert.deepEqual(games.map(g => [g.home, g.n, g.top]), [['Northwestern', 1, 0], ['Wake Forest', 2, 1], ['Georgia', 2, 1]]);      // the final has nobody of this class
  assert.deepEqual(games[1].sides.map(s => [s.school, s.players.map(p => p.id)]), [['Texas', [1, 2]], ['Wake Forest', []]]);
  assert.deepEqual(games[1].best.map(p => p.id), [2]);
  assert.deepEqual([sitsOut(d, d.prospects[0]).out, sitsOut(d, d.prospects[1]).out, sitsOut(d, d.prospects[2])], [true, false, null]);
  assert.deepEqual(stars.map(s => [s.game, s.players.map(p => p.id)]), [['senior_bowl', [1]], ['shrine', [4]]]);
  assert.deepEqual(field(d, Date.parse('2027-02-01T00:00Z')).stars.map(s => s.game), ['shrine']);
  assert.deepEqual([nextGame(d, d.prospects[0], now).against, nextGame(d, d.prospects[2], now).against, nextGame(d, d.prospects[3], now)], ['Wake Forest', 'Northwestern', null]);
  assert.deepEqual(field({ prospects: d.prospects }, now), { games: [], later: [], stars: [] });      // an older data set without the file
});
test('playoff games without teams yet are listed until the schedule has them, and until they are over', () => {
  const d = D(), later = [{ at: '2027-01-09T00:30Z', round: 'Playoff semifinal', name: 'Allstate Sugar Bowl' }, { at: '2027-01-16T00:30Z', round: 'Playoff semifinal', name: 'Capital One Orange Bowl' }];
  d.college_games.later = later;
  assert.deepEqual(field(d, now).later.map(x => x.name), ['Capital One Orange Bowl']);
  assert.deepEqual(field(d, Date.parse('2027-01-17T00:00Z')).later, []);
  d.college_games.games = [];
  assert.equal(field(d, now).later.length, 2);
});
test('the live schedule: a file that was cut off on the way changes nothing, a whole one does', async () => {
  const had = [globalThis.fetch, globalThis.document, globalThis.localStorage], kept = {};
  globalThis.document = { dispatchEvent: () => true };
  globalThis.localStorage = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  const answer = body => { globalThis.fetch = async () => ({ ok: true, text: async () => body }); };
  const soon = days => new Date(Date.now() + days * 864e5).toISOString(), file = [HEAD, line('postseason', soon(-9), 'Texas', 'Navy', '', { done: 'TRUE' }), line('postseason', soon(2), 'Texas', 'Iowa', 'Rose Bowl'),
    line('postseason', soon(3), 'Northwestern', 'Virginia', 'Pinstripe Bowl'), line('postseason', soon(4), 'Army', 'Navy', 'Nobody Bowl')];
  try {
    const d = D(), before = d.college_games.games;
    d.college_games.rows = 4;
    answer(file.slice(0, 3).join('\n'));
    assert.equal(await refreshCollege(d), false);
    assert.equal(d.college_games.games, before);
    assert.deepEqual(kept, {});
    answer(file.join('\n'));
    assert.equal(await refreshCollege(d), true);
    assert.deepEqual(d.college_games.games.map(g => g.name), ['Rose Bowl', 'Pinstripe Bowl']);
    assert.ok(d.college_games.live && kept['mockdraft2027.college.v1']);
  } finally { [globalThis.fetch, globalThis.document, globalThis.localStorage] = had; }
});
test('the Excel file: a row for every player and game', async () => {
  const d = D(), { games, stars } = field(d, now), [sheet] = watchFile(d, games, stars);
  assert.deepEqual(sheet.rows.map(r => [r[2], r[5], r[8], r[10]]), [['Bad Boy Mowers Pinstripe Bowl', 'C', 'Northwestern', null], ['Rose Bowl', 'A', 'Wake Forest', 'Out'], ['Rose Bowl', 'B', 'Wake Forest', 'In doubt'],
    ['Allstate Sugar Bowl', 'A', 'Georgia', 'Out'], ['Allstate Sugar Bowl', 'B', 'Georgia', 'In doubt'], ['Senior Bowl', 'A', null, null], ['Shrine Bowl', 'D', null, null]]);
  assert.ok(sheet.rows.every(r => r.length === sheet.cols.length));
  assert.ok((await workbook(watchFile(d, games, stars))).length > 2000);
});
test('the built-in file: every game has two schools, everybody on the list is in the class', () => {
  const S = load('college_games'), P = load('prospects'), ids = new Set(P.map(p => String(p.id))), schools = new Set(P.map(p => p.school));
  assert.ok(S.games.every(g => g.home && g.away && (schools.has(g.home) || schools.has(g.away)) && /^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(g.at)));
  assert.ok(Object.entries(S.out).every(([id, x]) => ids.has(id) && ['out', 'maybe'].includes(x[0]) && x[1] && x[2] && /^\d{4}-\d\d-\d\d$/.test(x[3])));
  assert.deepEqual(S.stars.map(s => s.game), ['senior_bowl', 'shrine']);
  assert.ok(S.rows > 900 && S.later.every(x => x.name && x.where && x.round && /^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(x.at)));
});
