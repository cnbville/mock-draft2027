import test from 'node:test';
import assert from 'node:assert/strict';
import { join, fits } from '../app/js/past-drafts.js';
import { record, search, applyFilters, sortRows, totals, seasonsOf, result, weekLabel, lowGood, near, oneOff, teamsIn, whereTest, conferences, updateWords, gameWeeks, singleGames, latest, sayOf, nthTest } from '../app/js/tracker.js';

const teams = { ncaa: { 1: { name: 'Ohio State', confs: [[2014, 'Big Ten', 2]] }, 2: { name: 'Ohio', confs: [[2014, 'MAC', 1]] }, 3: { name: 'San José State', confs: [[2014, 'MWC', 1]] },
  4: { name: 'Texas', confs: [[2014, 'Big 12', 2], [2024, 'SEC', 2]] }, 5: { name: 'Texas Tech', confs: [[2014, 'Big 12', 2]] }, 6: { name: 'North Dakota State', confs: [[2014, 'Missouri Valley', 0], [2026, 'MWC', 1]] } },
nfl: { 9: { name: 'Seattle Seahawks', confs: [[2006, 'NFC West', 0]] }, 8: { name: 'Denver Broncos', confs: [[2006, 'AFC West', 0]] } } };
const index = [
  [10, "Ja'Marr Smith Jr.", 'WR', 1, 9, [2020, 2021], [], [2022, 2023], 900, 80, 2022, 2022],
  [11, 'Will Smith', 'ED', 2, null, [2024], [2022, 2023], [], 500, 61, null, 2025],
  [12, 'José Willis', 'QB', 3, null, [], [2026], [], 100, null, null, null],
  [13, 'Tom Old', 'QB', null, 9, [], [], [2006], 5000, 90, 2000, null],
].map(r => record(r, teams));
const ids = o => search(index, o, teams).map(p => p.id);

test('search: names ignore accents, case and apostrophes, and any word order', () => {
  assert.deepEqual(ids({ q: 'jamarr' }), [10]);
  assert.deepEqual(ids({ q: 'JOSE wil' }), [12]);
  assert.deepEqual(ids({ q: 'smith will' }), [11]);
});
test('search: a school, NFL team or position can narrow a name, but never match without one', () => {
  assert.deepEqual(ids({ q: 'smith ohio state' }), [10]);
  assert.deepEqual(ids({ q: 'smith seattle' }), [10]);
  assert.deepEqual(ids({ q: 'smith edge' }), [11]);
  assert.deepEqual(ids({ q: 'ohio' }), []);
});
test('search: level and season are checked together', () => {
  assert.deepEqual(ids({ level: 'college' }), [10, 11, 12]);
  assert.deepEqual(ids({ level: 'fbs', season: '2022' }), []);
  assert.deepEqual(ids({ level: 'college', season: '2022' }), [11]);
  assert.deepEqual(ids({ level: 'nfl' }), [13, 10]);
  assert.deepEqual(ids({ pos: 'QB', school: 'san jose' }), [12]);
});
// Texas Tech in 2022, Texas since 2023 (its first SEC season is 2024), then Seattle and, in the middle of 2026, Denver
const mover = record([30, 'Moe Ver', 'CB', 4, 8, [2022, 2023, 2024], [], [2025, 2026], 700, 70, 2025, 2025, [[[2022, 5], [2023, 4]], [[2025, 9], [2026, 9], [2026, 8]]]], teams);
test('teams by season: transfers and trades', () => {
  assert.deepEqual([2022, 2023, 2024].map(y => teamsIn(mover, 'fbs', y)), [[5], [4], [4]]);
  assert.deepEqual([2025, 2026].map(y => teamsIn(mover, 'nfl', y)), [[9], [9, 8]]);
  assert.deepEqual(teamsIn(index[0], 'fbs', 2020), [1]);
  assert.deepEqual(mover.schools, ['Texas Tech', 'Texas']);
  const hit = o => search([mover], o, teams).length === 1;
  assert.ok(hit({ school: 'texas tech' }) && hit({ school: 'texas tech', season: '2022' }) && !hit({ school: 'texas tech', season: '2023' }));
  assert.ok(hit({ school: 'seattle' }) && !hit({ school: 'seattle', level: 'college' }) && hit({ school: 'broncos', season: '2026' }) && !hit({ school: 'broncos', season: '2025' }));
  assert.ok(hit({ q: 'ver texas tech' }), 'an earlier school can narrow a name');
});
test('past drafts: joined by PFF id, else by name and year', () => {
  const index = [[1, 'Ann Id', 'QB', 1, 9, [2021, 2022], [], [2023], 900, 80, 2023], [2, 'By Name Jr.', 'WR', 1, 9, [2024, 2025], [], [2026], 900, 80, 2026], [3, 'Un Drafted', 'WR', 1, 9, [2021], [], [2022], 90, 60, 2022],
    [4, 'In College', 'WR', 1, null, [2026], [], [], 90, 60, null], [5, 'Not Known', 'S', 1, 9, [], [], [2022], 90, 60, 2022], [6, 'Same Lost', 'S', 1, 9, [], [], [2008], 90, 60, 2008], [7, 'Never Played', 'S', 1, null, [2025], [], [], 90, 60, null]].map(r => record(r, teams));
  const row = (year, round, no, id, name) => [year, round, no, 'NYJ', id, name, 'WR', 'Texas', 10, 1, 0, 0, 5, 2026];
  const past = join({ first: 2006, read: '2026-12-24', picks: [row(2008, 5, 150, 0, 'Sam Lost'), row(2023, 1, 1, 1, 'Ann Id'), row(2026, 3, 70, 0, 'By Name'), row(2026, 7, 250, 0, 'Never Played'), row(2026, 7, 251, 0, 'In College')],
    people: { 1: ['2001-01-01', 75, 220, 9], 2: ['', null, null, null], 3: ['', 70, 190, null], 6: ['', 70, 190, null] } }, index);
  const got = index.map(p => past.of(p));
  assert.deepEqual(got.map(k => (k?.no ?? k)), [1, 70, 'none', null, null, null, 250]);     // Same Lost could be the pick called Sam Lost, so nothing is said
  assert.deepEqual(got.map(k => [fits(k, 'any'), fits(k, '1'), fits(k, 'none'), fits(k, '')].map(Number).join('')), ['1101', '1001', '0011', '0001', '0001', '0001', '1001']);
  assert.equal(past.person(index[0]).photo, 'https://a.espncdn.com/i/headshots/nfl/players/full/9.png');
  assert.equal(past.person(index[3]), null);
});
test('experience: which season of his it was, college and NFL apart', () => {
  const span = (lg, from) => Array.from({ length: 2027 - from }, (_, i) => ({ lg, season: from + i })), seasons = [...span('fbs', 2014), ...span('fcs', 2014), ...span('nfl', 2006)];
  const which = (p, lg, season) => ['1', '2', '3', '4'].filter(n => nthTest(seasons, n)(p, lg, season)).join();
  const [jamarr, will, , old] = index;
  assert.equal(nthTest(seasons, ''), null);
  const moved = nthTest(seasons, 'moved');
  assert.deepEqual([[ 'fbs', 2022], ['fbs', 2023], ['fbs', 2024], ['nfl', 2025], ['nfl', 2026], ['nfl', 0], ['fbs', 0]].map(([lg, y]) => moved(mover, lg, y)), [false, true, false, false, true, true, false], 'a transfer and a trade, but not his step into the NFL');
  assert.deepEqual([2019, 2020, 2021, 0].map(y => which(jamarr, 'fbs', y)), ['', '1', '2', '2']);      // no season: his latest in college
  assert.deepEqual([2021, 2022, 2023, 0].map(y => which(jamarr, 'nfl', y)), ['', '1', '2', '2']);
  assert.deepEqual([2022, 2023, 2024].map(y => which(will, 'fbs', y)), ['1', '2', '3'], 'two FCS seasons come before the FBS one');
  assert.equal(which(old, 'nfl', 2006), '', 'he was there when the files begin');
  const early = record([40, 'Ear Ly', 'S', 1, null, [2014, 2015, 2017, 2018], [], [], 90, 60, null, null], teams), late = record([41, 'La Te', 'S', 1, null, [2015, 2016, 2017, 2018, 2019], [], [], 90, 60, null, null], teams);
  assert.deepEqual([2014, 2015, 2017, 2018].map(y => which(early, 'fbs', y)), ['', '', '', '4']);
  assert.deepEqual([2015, 2018, 2019].map(y => which(late, 'fbs', y)), ['1', '4', '4']);
});
test('conference filter: the conference of his school in that season', () => {
  const hit = o => search([mover], o, teams).length === 1;
  assert.ok(hit({ conf: 'SEC' }) && hit({ conf: 'SEC', season: '2024' }) && !hit({ conf: 'SEC', season: '2023' }) && hit({ conf: 'Big 12', season: '2023' }));
  assert.ok(hit({ conf: 'Big 12', school: 'texas' }) && !hit({ conf: 'SEC', school: 'texas tech' }), 'team and conference must fit the same season');
  assert.ok(hit({ conf: 'NFC' }) && hit({ conf: 'AFC West' }) && !hit({ conf: 'AFC', season: '2025' }) && !hit({ conf: 'AFC North' }));
  assert.ok(hit({ conf: 'power' }) && !hit({ conf: 'other' }) && !hit({ conf: 'power', level: 'nfl' }));
  assert.deepEqual(ids({ conf: 'other' }), [11, 12]);
  assert.equal(whereTest(teams, {}), null);
  const at = whereTest(teams, { school: 'Texas' });
  assert.ok(at('fbs', 4, 2020) && !at('fbs', 5, 2020), 'a full name is that team alone');
  assert.ok(whereTest(teams, { school: 'texas t' })('fbs', 5, 2020));
});
test('conferences to choose from follow the level and the season', () => {
  const T = { meta: { teams, seasons: [['fbs', 2023], ['fbs', 2026], ['fcs', 2023], ['fcs', 2026], ['nfl', 2026]].map(([lg, season]) => ({ lg, season })) } };
  assert.deepEqual(conferences(T, ['fbs'], '2023').fbs, ['power', 'other', 'Big 12', 'Big Ten', 'MAC', 'MWC']);
  assert.ok(conferences(T, ['fbs'], '2026').fbs.includes('SEC'));
  assert.deepEqual(conferences(T, ['fcs'], ''), { fcs: ['Missouri Valley'] });
  assert.deepEqual(conferences(T, ['fcs'], '2026'), {});
  assert.deepEqual(conferences(T, ['nfl'], '').nfl, ['AFC', 'NFC', 'AFC West', 'NFC West']);
});
test('search: players who match equally well come in the order asked for, and one word is a last name as often as a first', () => {
  const two = [[30, 'Smith Snowden', 'CB', 1, null, [2025], [], [], 900, 80, null, null], [31, 'Jeremiah Smith', 'WR', 1, null, [2026], [], [], 600, 91, null, null]].map(r => record(r, teams));
  assert.deepEqual(search(two, { q: 'smith' }).map(p => p.id), [30, 31]);
  assert.deepEqual(search(two, { q: 'smith' }, teams, (a, b) => b.last - a.last).map(p => p.id), [31, 30]);
  assert.deepEqual(search(two, { q: 'jeremiah smith' }, teams, (a, b) => b.snaps - a.snaps).map(p => p.id), [31]);
  assert.deepEqual(search([record([32, 'John Wa‘a', 'G', 1, null, [2017], [], [], 600, 61, null, null], teams)], { q: 'waa' }).map(p => p.id), [32]);
});
test('record: first and last season span every level', () => {
  assert.deepEqual([index[0].first, index[0].last, index[3].first], [2020, 2023, 2006]);
  assert.deepEqual(seasonsOf(index[1]).map(s => `${s.lg}${s.season}`), ['fbs2024', 'fcs2023', 'fcs2022']);
});
test('stat filters: missing stats never pass, blank filters are ignored', () => {
  const rows = [{ id: 1, pos: 'WR', v: { tgt: 50, yprr: 2 } }, { id: 2, pos: 'TE', v: { tgt: 80, yprr: null } }, { id: 3, pos: 'WR', v: { tgt: 0, yprr: 9 } }];
  assert.deepEqual(applyFilters(rows, [{ key: 'tgt', op: 'min', value: '40' }]).map(r => r.id), [1, 2]);
  const line = ['G', 'C', 'T', 'ED'].map((pos, id) => ({ id, pos, v: {} }));
  assert.deepEqual(['IOL', 'C', ''].map(pos => applyFilters(line, [], pos).map(r => r.pos).join()), ['G,C', 'C', 'G,C,T,ED'], 'IOL is guards and centers');
  assert.deepEqual(applyFilters(rows, [{ key: 'yprr', op: 'max', value: 3 }, { key: 'tgt', op: 'min', value: '' }]).map(r => r.id), [1]);
  assert.deepEqual(sortRows(rows, 'yprr', 1).map(r => r.id), [1, 3, 2]);
  assert.deepEqual(sortRows(rows, 'yprr', -1).map(r => r.id), [3, 1, 2]);
});
test('stat filters: a value can be per game, and so can the order', () => {
  const rows = [{ id: 1, g: 12, v: { yds: 900 } }, { id: 2, g: 8, v: { yds: 800 } }, { id: 3, g: 0, v: { yds: 0 } }, { id: 4, g: 5, v: { yds: null } }];
  assert.deepEqual(applyFilters(rows, [{ key: 'yds', op: 'min', value: '80', per: true }]).map(r => r.id), [2]);
  assert.deepEqual(applyFilters(rows, [{ key: 'yds', op: 'min', value: '80' }]).map(r => r.id), [1, 2]);
  assert.deepEqual(sortRows(rows, 'yds', -1, true).map(r => r.id).slice(0, 2), [2, 1]);
  assert.deepEqual(sortRows(rows, 'yds', -1).map(r => r.id).slice(0, 2), [1, 2]);
});
// A season with three games: an edge rusher and a quarterback, and a kicker who only kicked
const col = keys => keys.map(k => [k, k, k, k === 'grade' ? 1 : 0]);
const played = { meta: { seasons: [{ lg: 'fbs', season: 2025, weeks: [1] }, { lg: 'fbs', season: 2026, weeks: [13, 17] }, { lg: 'fcs', season: 2026, weeks: [] }],
  groups: { off: { cols: col(['grade', 'snaps']), game: ['grade', 'snaps'] }, pass: { cols: col(['grade', 'yds']), game: ['grade', 'yds'] }, def: { cols: col(['grade', 'snaps', 'prs']), game: ['grade', 'snaps', 'prs'] },
    kick: { cols: col(['grade', 'fgm']), game: ['grade', 'fgm'] }, punt: { cols: col(['grade', 'att']), game: ['grade', 'att'] }, st: { cols: col(['grade']), game: [] } } } };
const game = (w, day, rows, at = [1, 2, 1, day, 31, 17]) => [w, ...at, rows];
const local = {
  'gm-off': [game(13, '2026-11-28', [[5, 'QB', 81.5, 60]]), game(17, '2026-12-19', [[5, 'QB', 70, 55]]), game(17, '2026-12-23', [[5, 'QB', 90.1, 62], [6, 'ED', null, 0]])],
  'gm-pass': [game(13, '2026-11-28', [[5, 'QB', 82, 300]]), game(17, '2026-12-19', [[5, 'QB', 71, 210]]), game(17, '2026-12-23', [[5, 'QB', 91, 402]])],
  'gm-def': [game(17, '2026-12-23', [[6, 'ED', 77.7, 40, 6]])], 'gm-kick': [game(17, '2026-12-23', [[7, 'K', 66, 3]])], 'gm-punt': [],
  'lb-off': [[5, 1, 'QB', 12, 80, 700]], 'lb-def': [[6, 1, 'ED', 12, 80.2, 500, 60]], 'lb-kick': [], 'lb-punt': [],
};
globalThis.fetch = async path => { const f = /^local\/s\/fbs-2026\/(.*)\.json$/.exec(path)?.[1]; return { ok: f in local, json: async () => structuredClone(local[f]) }; };
test('game weeks run from Tuesday to Monday, also through the bowls, and the last seven days come first', () => {
  assert.deepEqual(gameWeeks([[13, '2026-11-28'], [17, '2026-12-23'], [17, '2026-12-19'], [17, '2026-12-21'], [17, '2026-12-22']]).map(w => [w.from, w.to]),
    [['2026-12-19', '2026-12-23'], ['2026-12-22', '2026-12-23'], ['2026-12-19', '2026-12-21'], ['2026-11-28', '2026-11-28']]);
  assert.deepEqual(gameWeeks([[16, '2026-12-12'], [17, '2026-12-19']]).map(w => w.id), ['2026-12-19', '2026-12-12']);      // the newest week holds them all
  assert.deepEqual(gameWeeks([[2, ''], [15, null], [2, '']]).map(w => w.week), [15, 2]);      // no dates: PFF's own numbers
});
test('single games: a row for every player and game, with its stats by name', async () => {
  const rows = await singleGames(played, 'pass', [{ lg: 'fbs', season: 2026 }]);
  assert.deepEqual(rows.map(r => [r.id, r.w, r.day, r.team, r.opp, r.us, r.v.yds, r.season]), [[5, 13, '2026-11-28', 1, 2, 31, 300, 2026], [5, 17, '2026-12-19', 1, 2, 31, 210, 2026], [5, 17, '2026-12-23', 1, 2, 31, 402, 2026]]);
  assert.deepEqual(sortRows(applyFilters(rows, [{ key: 'yds', op: 'min', value: 250 }]), 'yds').map(r => r.v.yds), [402, 300]);
});
test('latest games: the last seven days or a week, his overall grade, the stats of his position and his season', async () => {
  const now = await latest(played, ['fbs', 'fcs']), { weeks, week, rows } = await latest(played, ['fbs', 'fcs'], '2026-12-23');
  assert.deepEqual([now.week.from, now.week.to, now.rows.filter(r => r.id === 5).map(r => r.v.yds), now.rows.length], ['2026-12-19', '2026-12-23', [210, 402], 4]);
  assert.deepEqual([weeks.length, week.from, rows.length], [4, '2026-12-23', 3]);
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.deepEqual([by[5].grade, by[5].usual, by[5].group, by[5].v.yds], [90.1, 80, 'pass', 402]);
  assert.deepEqual([by[6].side, by[6].grade, by[6].snaps, by[6].v.prs, by[6].usual], ['def', 77.7, 40, 6, 80.2]);
  assert.deepEqual([by[7].grade, by[7].snaps, by[7].usual, by[7].group], [66, null, null, 'kick']);
  assert.deepEqual((await latest(played, ['fbs'], '2026-11-28')).rows.map(r => r.grade), [81.5]);
  assert.deepEqual((await latest(played, ['fcs'])).rows, []);
  assert.ok(sayOf('def', 'ED').indexOf('prs') < 3 && !sayOf('def', 'CB').includes('prs') && sayOf('kick', 'K') === undefined);
});
test('search: spaced initials and one-letter slips', () => {
  const cj = record([20, 'C.J. Stroud', 'QB', 1, null, [2022], [], [], 900, 90, 2023, null], teams);
  assert.deepEqual(search([cj], { q: 'c j stroud' }).map(p => p.id), [20]);
  assert.deepEqual(near([cj, ...index], 'cj strod').map(p => p.id), [20]);
  assert.deepEqual(near([cj, ...index], 'cj').map(p => p.id), []);
  assert.ok(oneOff('smth', 'smith') && oneOff('smiht', 'smith') && oneOff('smitt', 'smith') && !oneOff('smart', 'smith'));
});
test('totals add counting stats only', () => {
  const cols = [['grade', '', '', 1], ['yds', '', '', 0], ['long', '', '', 0], ['td', '', '', 0]];
  assert.deepEqual(totals([[80, 100, 40, null], [70, 50, 60, null]], cols), [null, 150, 60, null]);
});
test('totals work out career rates from the sums', () => {
  const cols = ['att', 'cmp', 'yds', 'td', 'int', 'ypa', 'cmp_pct', 'rtg', 'grade'].map((k, i) => [k, '', '', i < 5 ? 0 : 1]);
  const [, , , , , ypa, pct, rtg, grade] = totals([[10, 5, 100, 1, 0, 10, 50, 0, 80], [30, 20, 200, 1, 1, 6.7, 66.7, 0, 70]], cols, 'pass');
  assert.equal(ypa, 7.5); assert.equal(pct, 62.5); assert.equal(rtg.toFixed(1), '91.7'); assert.equal(grade, null);
  assert.equal(totals([[0, 0, 0, 0, 0, null, null, null, null]], cols, 'pass')[5], null);
});
test('the first click on a column shows the best players first', () => {
  assert.ok(lowGood('pass', 'int') && !lowGood('def', 'int') && lowGood('def', 'rtg') && !lowGood('pass', 'rtg') && lowGood('block', 'sk') && !lowGood('def', 'sk'));
});
test('labels', () => {
  assert.equal(result(21, 14), 'W 21-14'); assert.equal(result(0, 3), 'L 0-3'); assert.equal(result(null, 3), '');
  assert.equal(weekLabel('nfl', 32), 'Super Bowl'); assert.equal(weekLabel('fbs', 5), 'Week 5');
});
test('getting new PFF data: what the Mac app is doing, in plain words', () => {
  assert.deepEqual([
    { phase: 'idle' }, { phase: 'look' }, { phase: 'fetch', done: 0, total: 0 }, { phase: 'fetch', done: 12, total: 434 }, { phase: 'read', done: 2, total: 3 },
    { phase: 'read', done: 0, total: 0 }, { phase: 'idle', fetched: true, updated: 345, failed: 0 }, { phase: 'idle', error: 'No key.' },
  ].map(updateWords), ['', 'Looking for new PFF files', 'Asking PFF which games there are', 'Getting new PFF data: 12 of 434', 'Reading your PFF files: 2 of 3',
    'Rating the draft class', '345 files updated.', 'No key.']);
});
