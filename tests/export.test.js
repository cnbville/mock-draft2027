import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { workbook, crc32, letters } from '../app/js/xlsx.js';
import { together } from '../app/js/careers.js';
import { playersFile, statsFile, careersFile, changesFile, gamesFile, latestFile, historyFile, compareFile, draftsFile, combineFile, rosterFile, fileName } from '../app/js/export.js';
import { record } from '../app/js/tracker.js';
import { changes } from '../app/js/changes.js';

// Opens an .xlsx again: {file path: text}. Every size, offset and checksum in the zip has to be right for this to work.
function open(bytes) {
  const v = new DataView(bytes.buffer), out = {}, text = new TextDecoder(), end = bytes.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50);
  for (let i = 0, p = v.getUint32(end + 16, true); i < v.getUint16(end + 10, true); i++) {
    const [method, crc, size, raw, len, at] = [v.getUint16(p + 10, true), v.getUint32(p + 16, true), v.getUint32(p + 20, true), v.getUint32(p + 24, true), v.getUint16(p + 28, true), v.getUint32(p + 42, true)];
    const name = text.decode(bytes.subarray(p + 46, p + 46 + len)), from = at + 30 + v.getUint16(at + 26, true), data = bytes.subarray(from, from + size), body = method ? inflateRawSync(data) : data;
    assert.equal(body.length, raw); assert.equal(crc32(body), crc);
    out[name] = text.decode(body);
    p += 46 + len;
  }
  return out;
}
const strings = f => [...f['xl/sharedStrings.xml'].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(m => m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
// One sheet as rows of {A: value}
const cells = (f, n) => [...f[`xl/worksheets/sheet${n}.xml`].matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map(r => Object.fromEntries([...r[1].matchAll(/<c r="([A-Z]+)\d+" s="(\d)"( t="s")?><v>([^<]*)<\/v><\/c>/g)].map(m => [m[1], m[3] ? strings(f)[+m[4]] : +m[4]])));

test('xlsx: text, numbers, dates and empty cells arrive as they are', async () => {
  const f = open(await workbook([{ name: 'A/B: [one]', cols: [{ label: 'Player' }, { label: 'Day', type: 'date' }, { label: 'Rate', type: 2 }], rows: [['José "Smitty" <Jr.> & Co', '2025-08-31', 2.345], ['Zero', null, { v: 0, type: 1 }]] },
    { name: 'a/b: [ONE]', cols: [{ label: 'x' }], rows: [] }]));
  assert.deepEqual(cells(f, 1), [{ A: 'Player', B: 'Day', C: 'Rate' }, { A: 'José "Smitty" <Jr.> & Co', B: 45900, C: 2.345 }, { A: 'Zero', C: 0 }]);
  assert.match(f['xl/workbook.xml'], /name="A B   one" .*name="a b   ONE \(2\)"/);
  assert.match(f['xl/worksheets/sheet1.xml'], /<autoFilter ref="A1:C3"\/>/);
  assert.deepEqual([0, 25, 26, 51, 52, 701, 702].map(letters), ['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
});

const teams = { ncaa: { 1: { name: 'Ohio State', confs: [[2014, 'Big Ten', 2]] }, 4: { name: 'Texas', confs: [[2014, 'Big 12', 2], [2024, 'SEC', 2]] }, 9: { name: 'East Shrine' } }, nfl: { 7: { name: 'Denver Broncos', confs: [[2006, 'AFC West', 0]] } } };
const groups = { rec: { label: 'Receiving', game: ['tgt', 'yds'], cols: [['grade', 'Route', 'PFF receiving grade', 1], ['tgt', 'Tgt', 'Targets', 0], ['rec', 'Rec', 'Receptions', 0], ['yds', 'Yds', 'Yards', 0], ['routes', 'Routes', 'Routes run', 0], ['yprr', 'YPRR', 'Yards per route run', 2]] } };
const p = record([5, 'Al Pha', 'WR', 1, 7, [2023, 2024, 2025], [], [2026], 1500, 71.2, 2026, 2026, [[[2023, 4], [2025, 1]], 0]], teams);
const T = { meta: { teams, groups, seasons: [{ lg: 'nfl', season: 2026, through: '2026-12-21' }] }, byId: new Map([[5, p]]) };
const headings = s => s.cols.map(c => c.label);

test('export: a player list keeps earlier schools and explains its columns', () => {
  const [list, about] = playersFile(T, [p], [['Conference', 'SEC']]);
  const row = Object.fromEntries(headings(list).map((k, i) => [k, list.rows[0][i]]));
  assert.deepEqual([row.Player, row['Latest school'], row.Conference, row['Earlier schools'], row['NFL team'], row['College seasons'], row['NFL seasons'], row.Snaps], ['Al Pha', 'Ohio State', 'Big Ten', 'Texas', 'Denver Broncos', 3, 1, 1500]);
  assert.ok(about.rows.some(r => r[0] === 'Conference' && r[1] === 'SEC') && about.rows.some(r => r[0] === 'Source' && /December 21, 2026/.test(r[1])));
});
test('export: a season against the one before has three columns per stat, counts per game', () => {
  const line = (season, team, g, v) => ({ id: 5, team, pos: 'WR', g, season, lg: 'fbs', v: { grade: null, tgt: null, rec: null, yds: null, routes: null, yprr: null, ...v } });
  const [list, about] = changesFile(T, 'rec', changes([line(2023, 4, 10, { grade: 60, yds: 300 }), line(2024, 1, 12, { grade: 72.5, yds: 900 })], [{ lg: 'fbs', season: 2024 }], groups.rec.cols));
  const row = Object.fromEntries(headings(list).map((k, i) => [k, list.rows[0][i]]));
  assert.equal(list.rows[0].length, list.cols.length);
  assert.deepEqual([row.Season, row.Team, row.Conference, row.Games, row['Team before'], row['Games before']], [2024, 'Ohio State', 'Big Ten', 12, 'Texas', 10]);
  assert.deepEqual(['PFF receiving grade, season before', 'PFF receiving grade', 'PFF receiving grade, change', 'Yards per game, season before', 'Yards per game', 'Yards per game, change', 'Targets per game, change'].map(k => row[k]), [60, 72.5, 12.5, 30, 75, 45, null]);
  for (const c of groups.rec.cols) assert.equal(about.rows.filter(r => r[0] === c[2]).length, 1, c[2]);
});
test('export: past drafts, and where a player was drafted', () => {
  const [list, about] = draftsFile(T, [{ year: 2026, round: 1, no: 5, team: 'DEN', club: 'Denver Broncos', id: 5, name: 'Al Pha', pos: 'WR', college: 'Ohio State', grade: 80.1, games: 14, starts: 0, bowls: 0, allpro: 0, value: null, now: 71.2, last: 2026 },
    { year: 2012, round: 2, no: 0, club: 'Cleveland Browns', id: 0, name: 'No Number', pos: 'WR', college: 'Baylor', grade: null, now: null }]);
  assert.deepEqual(list.rows.map(r => [r[1], r[2], r[3]]), [[1, 5, 'Denver Broncos'], [2, null, 'Cleveland Browns']]);
  assert.ok(list.rows.every(r => r.length === list.cols.length));
  for (const label of ['College grade', 'Career value', 'Pick']) assert.ok(about.rows.some(r => r[0] === label && r[2]), label);
  const [players] = playersFile(T, [p], [], () => [1, 5, 'Denver Broncos']), row = Object.fromEntries(headings(players).map((k, i) => [k, players.rows[0][i]]));
  assert.deepEqual([row.Round, row.Pick, row['Drafted by'], row['PFF player id']], [1, 5, 'Denver Broncos', 5]);
});
test('export: stat rows carry the conference of that season, and every stat is explained', () => {
  const rows = [2023, 2024].map(season => ({ id: 5, team: 4, pos: 'WR', g: 12, season, lg: 'fbs', v: { grade: 80.1, tgt: 90, rec: 60, yds: 900, routes: 400, yprr: 2.25 } }));
  const [list, about] = statsFile(T, 'rec', rows), at = headings(list).indexOf('Conference');
  assert.deepEqual(list.rows.map(r => r[at]), ['Big 12', 'SEC']);
  assert.equal(list.rows[0].length, list.cols.length);
  for (const c of groups.rec.cols) assert.ok(about.rows.some(r => r[0] === c[2] && r[1].length > 12 && /PFF/.test(r[2])), c[2]);
});
test('export: per game and the 2027 board, as on the screen', () => {
  const rows = [{ id: 5, team: 4, pos: 'WR', g: 12, season: 2026, lg: 'fbs', v: { grade: 80.1, tgt: 90, rec: 60, yds: 900, routes: 400, yprr: 2.25 } }];
  const [list, about] = statsFile(T, 'rec', rows, [], { at: () => 14, per: true }), row = Object.fromEntries(headings(list).map((k, i) => [k, list.rows[0][i]]));
  assert.deepEqual([row['Yards per game'], row['Targets per game'], row['PFF receiving grade'], row['Yards per route run'], row['2027 board'], row.Games], [75, 7.5, 80.1, 2.25, 14, 12]);
  assert.ok(about.rows.some(r => r[0] === '2027 board' && r[2] === 'Estimated') && about.rows.some(r => /^Yards/.test(r[0])));
  const [players] = playersFile(T, [p], [], null, () => null);
  assert.equal(players.rows[0][headings(players).indexOf('2027 board')], null);
  assert.equal(players.rows[0].length, players.cols.length);
});
test('export: percentiles stand next to the stats that have one', () => {
  const rows = [{ id: 5, team: 4, pos: 'WR', g: 12, season: 2026, lg: 'fbs', v: { grade: 80.1, tgt: 90, rec: 60, yds: 900, routes: 400, yprr: 2.25 } }], rank = few => () => ({ few, of: c => (c[0] === 'yprr' ? 97 : 50) });
  const [list, about] = statsFile(T, 'rec', rows, [], { rank: rank(false) }), row = Object.fromEntries(headings(list).map((k, i) => [k, list.rows[0][i]]));
  assert.deepEqual([row['Yards per route run'], row['Yards per route run, percentile'], row['Yards, percentile'], row['PFF player id']], [2.25, 97, 50, 5]);
  assert.ok(!headings(list).includes('Targets, percentile'), 'targets are his role');
  assert.equal(list.rows[0].length, list.cols.length);
  assert.ok(about.rows.some(r => r[0] === 'Percentile' && /Computed/.test(r[2])));
  assert.equal(statsFile(T, 'rec', rows, [], { rank: rank(true) })[0].rows[0][headings(list).indexOf('Yards, percentile')], null, 'too few plays');
  assert.equal(statsFile(T, 'rec', rows, [], { rank: () => null })[0].rows[0].length, list.cols.length);
});
test('export: single games, and the games of a week', () => {
  const game = { id: 5, team: 4, pos: 'WR', season: 2026, lg: 'fbs', w: 13, opp: 1, home: 0, day: '2026-11-28', us: 14, them: 21 };
  const [list, about] = gamesFile(T, 'rec', [{ ...game, v: { grade: 80.1, yds: 120 } }], [], { at: () => 14 }), row = Object.fromEntries(headings(list).map((k, i) => [k, list.rows[0][i]]));
  assert.deepEqual([row.Date, row.Week, row.Team, row['Home or away'], row.Opponent, row.Result, row['Points against'], row.Conference, row.Yards, row['2027 board']], ['2026-11-28', 'Week 13', 'Texas', 'Away', 'Ohio State', 'Lost', 21, 'SEC', 120, 14]);
  assert.equal(list.rows[0].length, list.cols.length);
  assert.ok(about.rows.some(r => r[0] === 'Single games'));
  const [week] = latestFile(T, [{ ...game, group: 'rec', side: 'off', grade: 81.2, usual: 70, snaps: 55, v: { grade: 80.1, yds: 120 } }], [], { diff: r => r.grade - r.usual }), one = Object.fromEntries(headings(week).map((k, i) => [k, week.rows[0][i]]));
  assert.deepEqual([one.Snaps, one['Game grade'], one['Season grade'], Math.round(one['Against his season'])], [55, 81.2, 70, 11]);
  assert.match(one['What he did'], /Yards 120/);
  assert.equal(week.rows[0].length, week.cols.length);
});
test('export: a history has a sheet of seasons with career rows and a sheet of games', () => {
  const season = (lg, y, team, s, w, extra = {}) => ({ lg, season: y, line: { t: [team], pos: 'WR', g: 10, s: { rec: s }, w, ...extra } });
  const seasons = [season('nfl', 2026, 7, [70, 50, 30, 400, 300, 1.33]), season('fbs', 2025, 1, [80, 100, 70, 1000, 400, 2.5], [[1, 1, 4, 1, '2025-08-30', 21, 14, { rec: [9, 120] }], [2, 1, null, null, null, null, null, { rec: [3, 11] }]]),
    season('fbs', 2024, 4, [60, 100, 50, 600, 400, 1.5]), season('fbs', 2023, 9, [60, 2, 1, 9, 10, 0.9], null, { only: 1 })];
  const [list, games, versus, about] = historyFile(T, p, seasons, ['rec']);
  assert.deepEqual(list.rows.map(r => r[0]), [2026, 2025, 2024, 2023, 'College (computed)']);
  assert.deepEqual(list.rows.at(-1).slice(5), [20, null, 200, 120, 1600, 800, 2]);            // the all-star game is not in the career row
  assert.match(list.rows[3][1], /all-star/);
  assert.deepEqual(games.rows[0], ['2025-08-30', 2025, 'Week 1', 'FBS', 'Ohio State', 'Home', 'Texas', 'Won', 21, 14, 9, 120]);
  assert.deepEqual(games.rows[1].slice(5, 8), ['', undefined, '']);
  assert.deepEqual(versus.rows, [[2025, 'FBS', 'Power conference teams', 1, 9, 120]], 'Texas was in a power conference, the other opponent is unknown');
  assert.deepEqual(headings(versus).slice(2), ['Opponents', 'Games', 'Targets', 'Yards']);
  assert.equal(about.name, 'About');
});
test('export: the combine as a table, and on its own sheet in a history', () => {
  const v = { height: 71, weight: 165, forty: 4.21, vertical: 41, broad_jump: 131, bench: null, cone: null, shuttle: null }, pct = { height: 23, weight: 1, forty: 99, vertical: 95, broad_jump: 93 };
  const row = { year: 2024, id: 5, name: 'Al Pha', pos: 'WR', group: 'WR', college: 'Texas', round: 1, no: 28, team: 'KC', club: 'Kansas City Chiefs', v, pct, score: 6.2 };
  const [list, about] = combineFile(T, [row, { ...row, id: 0, round: null, no: 0, club: null }]), one = Object.fromEntries(headings(list).map((k, i) => [k, list.rows[0][i]]));
  assert.deepEqual([one['40-yard dash, seconds'], one['Broad jump, inches'], one['Broad jump, percentile'], one.Pick, one['Athletic score'], one['Bench press, repetitions']], [4.21, 131, 93, 28, 6.2, null]);
  assert.ok(list.rows.every(r => r.length === list.cols.length));
  assert.ok(about.rows.some(r => /^40-yard dash/.test(r[0]) && /seconds/.test(r[1])));
  const sheets = historyFile(T, p, [], [], row), sheet = sheets.find(s => s.name === 'Combine');
  assert.deepEqual(sheet.rows[2], ['40-yard dash', { v: 4.21, type: 2 }, 'seconds', 99]);
  assert.equal(sheet.rows.length, 6);
  for (const label of ['40-yard dash', 'Athletic score', 'Percentile']) assert.ok(sheets.at(-1).rows.some(r => r[0] === label), label);
});
test('export: whole careers, one row for each player', () => {
  const year = (season, team, g, v) => ({ id: 5, team, pos: 'WR', g, season, lg: 'fbs', v });
  const [list, about] = careersFile(T, 'rec', together([year(2023, 4, 10, { grade: 60, yds: 300, routes: 100 }), year(2024, 1, 12, { grade: 75, yds: 900, routes: 200 })], 'rec', groups.rec.cols), [], { at: () => 14 }), row = Object.fromEntries(headings(list).map((k, i) => [k, list.rows[0][i]]));
  assert.equal(list.rows.length, 1);
  assert.equal(list.rows[0].length, list.cols.length);
  assert.deepEqual([row['First season'], row['Last season'], row.Seasons, row.Games, row['Receiving yards'] ?? row.Yards], [2023, 2024, 2, 22, 1200]);
  const grade = headings(list).find(x => /grade, average/.test(x));
  assert.ok(row[grade] >= 60 && row[grade] <= 75);
  assert.ok(about.rows.some(r => r[0] === grade && /average of his seasons/.test(r[1]) && /^Computed/.test(r[2])));
});

test('export: a team season with its players, games and units', () => {
  const v = { grade: 80.1, tgt: 90, rec: 60, yds: 900, yprr: 2.25 }, him = { id: 5, who: p, pos: 'WR', g: 12, snaps: 700, nth: '2nd season', from: 'from Texas', to: 'Drafted No. 5, Broncos', by: { rec: v } };
  const line = { id: 5, pos: 'WR', grade: 91.2, snaps: 60 }, game = { w: 1, opp: 4, home: 1, day: '2025-08-30', us: 14, them: 7, best: { off: line, def: null } };
  const [list, games, units, about] = rosterFile(T, { name: 'Ohio State', at: { lg: 'fbs', season: 2025, team: 1 }, won: '1-0', conf: [2014, 'Big Ten', 2], parts: [{ title: 'Wide receivers', list: [him] }], games: [game], units: [{ key: 'rec', value: 74.25, n: 3, of: 136 }] }, { rec: 'Receiving' });
  const row = Object.fromEntries(headings(list).map((k, i) => [k, list.rows[0][i]]));
  assert.deepEqual([row['Part of the team'], row.Player, row.Snaps, row.Before, row['What came next'], row['Receiving: Yards'], row['PFF player id']], ['Wide receivers', 'Al Pha', 700, 'Texas', 'Drafted No. 5, Broncos', 900, 5]);
  assert.ok([list, games, units].every(s => s.rows.every(r => r.length === s.cols.length)));
  assert.deepEqual(games.rows[0].slice(1), ['2025-08-30', 'Week 1', 'Home', 'Texas', 14, 7, 'Al Pha', 91.2, null, null]);
  assert.deepEqual(units.rows, [['Receiving', 74.25, 3, 136]]);
  for (const label of ['Team', 'What came next', 'Best on offense', 'Place']) assert.ok(about.rows.some(r => r[0] === label && r[1]), label);
});
test('export: a comparison is the table on screen', () => {
  const rows = [{ col: groups.rec.cols[3], game: true, dec: 2, values: [83.3333, null], pct: [91, null] }, { col: groups.rec.cols[5], dec: 2, values: [2.5, 1.33], pct: [97, null] }];
  const [list, about] = compareFile(T, { group: 'rec', players: [{ name: 'Al Pha', when: '2025 FBS', place: true }, { name: 'Be Ta', when: '', place: false }], rows });
  assert.deepEqual(headings(list), ['Stat', 'Al Pha, 2025 FBS', 'Al Pha, percentile', 'Be Ta']);
  assert.deepEqual(list.rows, [['Yards, per game', { v: 83.3333, type: 2 }, 91, { v: null, type: 2 }], ['Yards per route run', { v: 2.5, type: 2 }, 97, { v: 1.33, type: 2 }]]);
  assert.ok(about.rows.some(r => r[0] === 'Percentile'));
  assert.equal(fileName('players', '', 'Smith-Njigba', 'Big Ten'), 'players-smith-njigba-big-ten.xlsx');
});
