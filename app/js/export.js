// What goes into the Excel files of the player tracker: every row of a list, not only the rows on screen, and a sheet that says
// what each column means and where it comes from. Pure (tests/export.test.js); ui/export.js has the button and saves the file.
//
//   playersFile(T, list, facts, drafted, at, note) / statsFile(T, group, rows, facts, {at, per, rank}) / careersFile(T, group, rows, facts, {at}) / changesFile(T, group, rows, facts, {at}) / gamesFile(T, group, rows, facts, {at}) / latestFile(T, rows, facts, {at, diff}) / historyFile(T, p, seasons, groups, tested, note) / compareFile(T, table) / draftsFile(T, rows, facts) / combineFile(T, rows, facts) / rosterFile(T, team, units)
//     -> [sheets] for xlsx.js workbook().   facts: [[label, text]] about the list, such as its filters
import { find } from './ui/glossary.js';
import { isCount, unmarked } from './compare.js';
import { valueOf } from './changes.js';
import { isAverage } from './careers.js';
import { dateLong } from './ui/fmt.js';
import { against, strongWords } from './splits.js';
import { TESTS, event } from './combine.js';
import { LEVELS, posLabel, confOf, confLabel, norm, statOf, totals, weekLabel } from './tracker.js';

const team = (T, lg, f) => T.meta.teams[lg === 'nfl' ? 'nfl' : 'ncaa'][f];
const conf = (T, lg, f, season) => confLabel(confOf(team(T, lg, f), season)?.[1]);
const now = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };

// Columns that are not PFF stats. means: said on the second sheet, for the ones a name doesn't explain
const COL = {
  player: { label: 'Player', width: 25 }, season: { label: 'Season', width: 9, type: 0 }, level: { label: 'Level', width: 8 }, pos: { label: 'Position', width: 10 },
  games: { label: 'Games', width: 8, type: 0, means: 'Games he played in.' }, team: { label: 'Team', width: 24 },
  conf: { label: 'Conference', width: 18, means: 'The conference of his school in that season, as PFF lists it. For NFL teams it is the division.' },
  id: { label: 'PFF player id', width: 11, type: 0, means: 'PFF\'s number for this player. It is the same in college and the NFL, so it can match this list with another one.' },
};
const PFR = 'Published by Pro Football Reference';
const BOARD = { label: '2027 board', width: 8, type: 0, means: 'His place on the board that the mock draft\'s computer teams start from: 80% public boards and 20% draft model. Empty when he is not in the 2027 class.', src: 'Estimated' };
const DRAFT = { year: { label: 'Draft', width: 8, type: 0 }, round: { label: 'Round', width: 8, type: 0 }, no: { label: 'Pick', width: 8, type: 0, means: 'The overall number of the pick. Empty for a pick in the supplemental draft.', src: PFR },
  team: { label: 'Drafted by', width: 23 } };
const statCol = (group, c) => ({ label: c[2], width: 12.5, type: c[3], key: `${group}.${c[0]}` });
const statCols = (T, group, keys) => T.meta.groups[group].cols.filter(c => !keys || keys.includes(c[0])).map(c => statCol(group, c));

function about(T, facts, cols) {
  const seen = new Set(), rows = [];
  for (const c of cols) {
    const e = c.key ? find(c.key, c.label) : c.means ? { text: c.means, src: c.src ?? '' } : null;
    if (!e || seen.has(c.key ?? c.label)) continue;
    seen.add(c.key ?? c.label);
    rows.push([e.title ?? c.label, e.text, e.src ?? '']);
  }
  const through = T.meta.seasons.reduce((a, s) => (s.through > a ? s.through : a), '');
  return { name: 'About', filter: false, freeze: 0, cols: [{ label: 'About this file', width: 30, type: 'bold' }, { label: '', width: 96, type: 'wrap' }, { label: '', width: 34, type: 'wrap' }],
    rows: [...facts, ['Source', `Grades and stats: PFF, from your own files, with games through ${dateLong(through)}. PFF licensed them to you, so don't publish them.`], ['Made', dateLong(now())], [],
      { head: ['Column', 'What it means', 'Where it comes from'] }, ...rows] };
}

// drafted(p) -> [round, pick, team], for where each player was drafted; at(id) -> his place on the 2027 board. Without them those columns stay out
const NOTE = { label: 'My note', width: 44, type: 'wrap', means: 'Your own note on him.', src: 'Yours' };
export function playersFile(T, list, facts = [], drafted = null, at = null, note = null) {
  const cols = [COL.player, COL.pos, { label: 'Latest school', width: 24 }, { ...COL.conf, means: 'The conference of his latest school in his last season there, as PFF lists it.' }, { label: 'Earlier schools', width: 26 },
    { label: 'NFL team', width: 23, means: 'His latest NFL team.' }, { label: 'College seasons', width: 10, type: 0, means: 'College seasons with snaps in your PFF files, which start in 2014.' },
    { label: 'NFL seasons', width: 10, type: 0, means: 'NFL seasons with snaps in your PFF files, which start in 2006.' },
    { label: 'First season', width: 9, type: 0 }, { label: 'Last season', width: 9, type: 0 }, { label: 'Snaps', width: 9, type: 0, means: 'Plays on offense and defense in all his seasons together, college and NFL.', src: 'Computed from your PFF files' },
    { label: 'Latest grade', width: 9, type: 1, means: 'PFF\'s overall offense or defense grade in his latest season, 0 to 100.', src: 'Published by PFF' },
    { label: 'Entered the NFL', width: 9, type: 0, means: 'The year he came into the NFL, drafted or not. Empty when PFF has none.', src: 'Published by PFF' },
    ...(drafted ? [DRAFT.round, DRAFT.no, { ...DRAFT.team, means: 'The NFL team that drafted him, or "Undrafted".' }] : []), ...(at ? [BOARD] : []), ...(note ? [NOTE] : []), COL.id];
  const rows = list.map(p => {
    const college = [...p.fbs, ...p.fcs], last = Math.max(...college);
    return [p.name, posLabel(p.pos), p.school, college.length ? conf(T, 'fbs', p.team, last) : '', p.schools.filter(s => s !== p.school).join(', '), p.nflName, new Set(college).size, p.pro.length, p.first, p.last, p.snaps, p.grade, p.draft, ...(drafted?.(p) ?? []), ...(at ? [at(p.id)] : []), ...(note ? [note(p.id) || null] : []), p.id];
  });
  return [{ name: 'Players', cols, rows }, about(T, [['Players', list.length], ...facts], cols)];
}

// per: the counting stats per game, as on the screen. rank: compare.js ranker(), for a percentile next to every stat that has one
export function statsFile(T, group, rows, facts = [], { at = null, per = false, rank = null } = {}) {
  const spec = T.meta.groups[group].cols, game = spec.map(c => per && isCount(c)), ranked = spec.map(c => rank && !unmarked(group, c));
  const stats = statCols(T, group).flatMap((c, i) => { const one = game[i] ? { ...c, label: `${c.label} per game`, type: 1 } : c; return ranked[i] ? [one, { label: `${one.label}, percentile`, width: 10, type: 0 }] : [one]; });
  const cols = [COL.player, COL.season, COL.level, COL.pos, COL.team, COL.conf, COL.games, ...stats, ...(at ? [BOARD] : []), COL.id];
  const line = r => { const his = rank?.(r); return spec.flatMap((c, i) => { const v = statOf(r, c[0], game[i]); return ranked[i] ? [v, his && !his.few ? his.of(c) : null] : [v]; }); };
  return [{ name: T.meta.groups[group].label, cols, rows: rows.map(r => [T.byId.get(r.id)?.name ?? 'Unknown', r.season, LEVELS[r.lg], posLabel(r.pos), team(T, r.lg, r.team)?.name, conf(T, r.lg, r.team, r.season), r.g,
    ...line(r), ...(at ? [at(r.id)] : []), r.id]) }, about(T, [['Player seasons', rows.length], ...facts], [...cols, ...(rank ? [{ label: 'Percentile', key: 'percentile' }] : [])])];
}

// Whole careers (careers.js): one row for each player
export function careersFile(T, group, rows, facts = [], { at = null } = {}) {
  const spec = T.meta.groups[group].cols, says = c => find(`${group}.${c[0]}`, c[2])?.text ?? '';
  const stats = spec.map(c => (isAverage(group, c, spec) ? { label: `${c[2]}, average`, width: 12.5, type: Math.max(1, c[3]), means: `${says(c)} Here it is the average of his seasons, each counted by how much he played.`, src: 'Computed from your PFF files' }
    : { label: c[2], width: 12.5, type: c[3], means: says(c), src: 'Computed from your PFF files' }));
  const cols = [COL.player, COL.pos, { label: 'Latest team', width: 24 }, { label: 'Teams before', width: 28 }, COL.level, { label: 'First season', width: 9, type: 0, means: 'His first season at this level in your PFF files. They start in 2014 for college and in 2006 for the NFL.' }, { label: 'Last season', width: 9, type: 0 },
    { label: 'Seasons', width: 9, type: 0, means: 'Seasons with stats of this kind.' }, { ...COL.games, means: 'Games he played in, all these seasons together.' }, ...stats, ...(at ? [BOARD] : []), COL.id];
  const names = r => [...new Set(r.seasons.map(s => s.team))].filter(f => f !== r.team).map(f => team(T, r.lg, f)?.name ?? 'Unknown').join(', ');
  return [{ name: `${T.meta.groups[group].label} careers`, cols, rows: rows.map(r => [T.byId.get(r.id)?.name ?? 'Unknown', posLabel(r.pos), team(T, r.lg, r.team)?.name, names(r), [...new Set(r.seasons.map(s => LEVELS[s.lg]))].join(', '), r.first, r.season, new Set(r.seasons.map(s => s.season)).size, r.g,
    ...spec.map(c => r.v[c[0]]), ...(at ? [at(r.id)] : []), r.id]) }, about(T, [['Careers', rows.length], ...facts], cols)];
}

// A season against the one before (changes.js): for every stat the season before, the newer one and the change
export function changesFile(T, group, rows, facts = [], { at = null } = {}) {
  const spec = T.meta.groups[group].cols, before = what => ({ means: `${what} in the season before.` });
  const cols = [COL.player, COL.season, COL.level, COL.pos, COL.team, COL.conf, COL.games, { label: 'Level before', width: 8, ...before('The level he played at') }, { label: 'Team before', width: 24, ...before('His team') },
    { label: 'Games before', width: 8, type: 0, ...before('Games he played in') },
    ...spec.flatMap(c => { const s = statCol(group, c), label = `${s.label}${isCount(c) ? ' per game' : ''}`, type = isCount(c) ? 1 : s.type; return [{ ...s, label: `${label}, season before`, type }, { ...s, label, type }, { ...s, label: `${label}, change`, type }]; }),
    ...(at ? [BOARD] : []), COL.id];
  return [{ name: `${T.meta.groups[group].label} against last`, cols, rows: rows.map(r => [T.byId.get(r.id)?.name ?? 'Unknown', r.season, LEVELS[r.lg], posLabel(r.pos), team(T, r.lg, r.team)?.name, conf(T, r.lg, r.team, r.season), r.g,
    LEVELS[r.was.lg], team(T, r.was.lg, r.was.team)?.name, r.was.g, ...spec.flatMap(c => [valueOf(r.was, c), valueOf(r.now, c), r.v[c[0]]]), ...(at ? [at(r.id)] : []), r.id]) }, about(T, [['Player seasons', rows.length], ...facts], [...cols.filter(c => !c.key), ...statCols(T, group)])];
}

// Single games. A game: {lg, season, w, team, opp, home, day, us, them}
const GAME = [{ label: 'Date', width: 11, type: 'date' }, COL.season, { label: 'Week', width: 18 }, COL.level, COL.team, { label: 'Home or away', width: 9 }, { label: 'Opponent', width: 24 }, { label: 'Result', width: 8 },
  { label: 'Points for', width: 9, type: 0 }, { label: 'Points against', width: 9, type: 0 }];
const gameRow = (T, { lg, season, w, team: f, opp, home, day, us, them }) => [day, season, weekLabel(lg, w), LEVELS[lg], team(T, lg, f)?.name, opp ? (home ? 'Home' : 'Away') : '', team(T, lg, opp)?.name,
  us == null || them == null ? '' : us > them ? 'Won' : us < them ? 'Lost' : 'Tied', us, them];
export function gamesFile(T, group, rows, facts = [], { at = null } = {}) {
  const { label, cols: all, game } = T.meta.groups[group], spec = game.map(k => all.find(c => c[0] === k));
  const cols = [COL.player, COL.pos, ...GAME, COL.conf, ...spec.map(c => statCol(group, c)), ...(at ? [BOARD] : []), COL.id];
  return [{ name: `${label} by game`, cols, rows: rows.map(r => [T.byId.get(r.id)?.name ?? 'Unknown', posLabel(r.pos), ...gameRow(T, r), conf(T, r.lg, r.team, r.season), ...spec.map(c => r.v[c[0]]), ...(at ? [at(r.id)] : []), r.id]) },
    about(T, [['Single games', rows.length], ...facts], cols)];
}

// The games of one week, everybody together: his grade in the game and what he did, in words
export function latestFile(T, rows, facts = [], { at = null, diff }) {
  const cols = [COL.player, COL.pos, ...GAME, { label: 'Snaps', width: 8, type: 0, means: 'Plays on offense or defense in this game.', src: 'Published by PFF' }, { label: 'Game grade', width: 9, type: 1, means: 'PFF\'s overall grade for this game, 0 to 100.', src: 'Published by PFF' },
    { label: 'Season grade', width: 9, type: 1, means: 'PFF\'s overall grade for his whole season, 0 to 100.', src: 'Published by PFF' }, { label: 'Against his season', width: 10, type: 1, means: find('game against season').text, src: find('game against season').src },
    { label: 'What he did', width: 80 }, ...(at ? [BOARD] : []), COL.id];
  const did = r => { const { cols: all, game } = T.meta.groups[r.group]; return game.map(k => all.find(c => c[0] === k)).filter(c => r.v[c[0]] != null && c[0] !== 'snaps').map(c => `${c[2]} ${r.v[c[0]]}`).join(', '); };
  return [{ name: 'Games', cols, rows: rows.map(r => [T.byId.get(r.id)?.name ?? 'Unknown', posLabel(r.pos), ...gameRow(T, r), r.snaps, r.grade, r.usual, diff(r), did(r), ...(at ? [at(r.id)] : []), r.id]) },
    about(T, [['Players', rows.length], ...facts], cols)];
}

// One player: a sheet per stat group with his seasons, then one with his games. groups: the ones he has, his main one first
const UNIT = { height: 'inches', weight: 'pounds', forty: 'seconds', vertical: 'inches', broad_jump: 'inches', bench: 'repetitions', cone: 'seconds', shuttle: 'seconds' };
// tested: his row of combine.js, or null
export function historyFile(T, p, seasons, groups, tested = null, note = '') {
  const sheets = [], all = [], names = s => s.line.t.map(f => team(T, s.lg, f)?.name ?? 'Unknown').join(', ');
  const base = [{ ...COL.season, width: 19, type: 'text' }, { ...COL.team, width: 26 }, COL.conf, COL.level, COL.pos, COL.games];
  for (const g of groups) {
    const spec = T.meta.groups[g], have = seasons.filter(s => s.line.s[g]);
    if (have.length) {
      const cols = [...base, ...statCols(T, g)], real = have.filter(s => !s.line.only);
      const sum = (label, list) => (list.length < 2 ? [] : [[`${label} (computed)`, null, null, null, null, list.reduce((a, s) => a + s.line.g, 0), ...totals(list.map(s => s.line.s[g]), spec.cols, g)]]);
      sheets.push({ name: spec.label, cols, filter: false, rows: [...have.map(s => [s.season, `${names(s)}${s.line.only ? ' (all-star game)' : ''}`, conf(T, s.lg, s.line.t.at(-1), s.season), LEVELS[s.lg], posLabel(s.line.pos), s.line.g, ...s.line.s[g]]),
        ...sum('NFL', real.filter(s => s.lg === 'nfl')), ...sum('College', real.filter(s => s.lg !== 'nfl'))] });
      all.push(...cols);
    }
  }
  for (const g of groups) {
    const spec = T.meta.groups[g], played = seasons.flatMap(s => (s.line.w ?? []).filter(w => w[7][g]).map(w => [s, w]));
    if (!played.length || !spec.game.length) continue;
    const cols = [...GAME, ...spec.game.map(k => statCol(g, spec.cols.find(c => c[0] === k)))];
    sheets.push({ name: `${spec.label} by game`, cols, rows: played.map(([s, [w, f, opp, home, day, us, them, st]]) => [...gameRow(T, { lg: s.lg, season: s.season, w, team: f, opp, home, day, us, them }), ...st[g]]) });
    all.push(...cols);
  }
  // His games against the strong teams next to the others, by season and over all his seasons at that level
  const versus = { label: 'Opponents', width: 28, means: find('strong opponents').text, src: find('strong opponents').src };
  for (const g of groups) {
    const rows = [], spec = T.meta.groups[g];
    for (const lg of ['fbs', 'fcs']) {
      const own = seasons.filter(s => s.lg === lg), list = own.map(s => [s.season, against(T, [s], g)]).filter(([, x]) => x), strong = strongWords(lg);
      if (list.length > 1) list.push([`All ${LEVELS[lg]} seasons`, against(T, own, g)]);
      for (const [when, x] of list) for (const [who, side] of [[strong[0].toUpperCase() + strong.slice(1), x.strong], ['All other teams', x.rest]]) if (side.games) rows.push([when, LEVELS[lg], who, side.games, ...side.v]);
    }
    if (!rows.length) continue;
    const cols = [{ ...COL.season, width: 19, type: 'text' }, COL.level, versus, COL.games, ...spec.game.map(k => statCol(g, spec.cols.find(c => c[0] === k)))];
    sheets.push({ name: `${spec.label} by opponent`, cols, filter: false, rows });
    all.push(...cols);
  }
  if (tested) {
    const cols = [{ label: event(tested.year), width: 22 }, { label: 'Result', width: 10, type: 0 }, { label: 'Unit', width: 12 }, { label: 'Percentile', width: 11, type: 0, means: find('combine.percentile').text, src: find('combine.percentile').src }];
    sheets.push({ name: 'Combine', cols, filter: false, rows: [...TESTS.filter(([k]) => tested.v[k] != null).map(([k, label]) => [label, { v: tested.v[k], type: UNIT[k] === 'seconds' ? 2 : tested.v[k] % 1 ? 1 : 0 }, UNIT[k], tested.pct[k] ?? null]),
      ...(tested.score == null ? [] : [['Athletic score (computed)', { v: tested.score, type: 1 }, 'of 10', null]])] });
    all.push(...cols, ...TESTS.map(([k, label]) => ({ label, key: `combine.${k}` })), { label: 'Athletic score', key: 'combine.score' });
  }
  return [...sheets, about(T, [['Player', p.name], ['Position', posLabel(p.pos)], ['Seasons', seasons.filter(s => !s.line.only).length], ...(note ? [['My note', note]] : [])], all)];
}

// Past drafts. rows: picks of past-drafts.js with club (the team's name), grade (his last college season) and now (his latest NFL season)
export function draftsFile(T, rows, facts = []) {
  const of = (key, label, width, type) => ({ label, width, type, means: find(`past.${key}`).text, src: find(`past.${key}`).src });
  const cols = [DRAFT.year, DRAFT.round, DRAFT.no, DRAFT.team, COL.player, COL.pos, { label: 'College', width: 24 }, of('college', 'College grade', 9, 1), of('games', 'NFL games', 9, 0), of('starts', 'Seasons as the starter', 10, 0),
    of('bowls', 'Pro Bowls', 8, 0), of('allpro', 'All-Pro', 8, 0), of('value', 'Career value', 9, 0), of('latest', 'Latest NFL grade', 10, 1), of('last', 'Last season', 9, 0), COL.id];
  return [{ name: 'Past drafts', cols, rows: rows.map(k => [k.year, k.round, k.no || null, k.club, k.name, posLabel(k.pos), k.college, k.grade, k.games, k.starts, k.bowls, k.allpro, k.value, k.now, k.last, k.id || null]) },
    about(T, [['Picks', rows.length], ...facts], cols)];
}

// The combine. rows: those of combine.js with club (the team's name). Jumps and heights in inches, so they can be sorted and averaged
export function combineFile(T, rows, facts = []) {
  const DEC = { height: 1, vertical: 1, forty: 2, cone: 2, shuttle: 2 };
  const of = (key, label, width, type) => ({ label, width, type, means: find(`combine.${key}`).text, src: find(`combine.${key}`).src });
  const cols = [{ label: 'Combine', width: 9, type: 0 }, COL.player, COL.pos, { label: 'College', width: 24 }, { ...DRAFT.round, means: 'The round in which he was drafted. 0 means undrafted, empty that it is not known.', src: PFR }, DRAFT.no, DRAFT.team, of('score', 'Athletic score', 9, 1),
    ...TESTS.map(([k, label]) => of(k, `${label}, ${UNIT[k]}`, 11, DEC[k] ?? 0)), ...TESTS.map(([k, label]) => ({ ...of('percentile', `${label}, percentile`, 11, 0) })), COL.id];
  return [{ name: 'Combine', cols, rows: rows.map(k => [k.year, k.name, posLabel(k.pos), k.college, k.round, k.no || null, k.club, k.score, ...TESTS.map(([t]) => k.v[t]), ...TESTS.map(([t]) => k.pct[t] ?? null), k.id || null]) },
    about(T, [['Players', rows.length], ...facts], cols)];
}

// One team's season. data: teamSeason() with name, at, won and parts [{title, list}]; units: the names of its units
const MORE = [['off', 'grade'], ['def', 'grade'], ['pass', 'grade'], ['rush', 'grade'], ['rec', 'grade'], ['block', 'pb_grade'], ['block', 'rb_grade'], ['def', 'rd_grade'], ['def', 'pr_grade'], ['def', 'cov_grade'], ['pass', 'yds'], ['pass', 'td'], ['pass', 'int'], ['rush', 'att'], ['rush', 'yds'], ['rush', 'td'],
  ['rec', 'tgt'], ['rec', 'rec'], ['rec', 'yds'], ['rec', 'td'], ['rec', 'yprr'], ['block', 'prs'], ['block', 'sk'], ['def', 'solo'], ['def', 'stop'], ['def', 'prs'], ['def', 'sk'], ['def', 'int'], ['def', 'pbu'], ['kick', 'fg_pct'], ['punt', 'net']];
export function rosterFile(T, { name, at: { lg, season }, won, conf: c, parts, games, units }, names) {
  const stats = MORE.map(([g, k]) => [g, k, T.meta.groups[g]?.cols.find(x => x[0] === k)]).filter(([, , x]) => x), next = find('team.next');
  const cols = [{ label: 'Part of the team', width: 24 }, COL.player, COL.pos, COL.games, { label: 'Snaps', width: 9, type: 0, means: 'His snaps on the side of the ball he played most.', src: 'Published by PFF' }, { label: 'His season', width: 12 }, { label: 'Before', width: 24 }, { label: 'What came next', width: 32, means: next.text, src: next.src },
    ...stats.map(([g, , x]) => ({ ...statCol(g, x), label: `${T.meta.groups[g].label}: ${x[2]}` })), COL.id];
  const of = (key, label, width, type) => ({ label, width, type, means: find(key).text, src: find(key).src }), game = [COL.season, { label: 'Date', width: 11, type: 'date' }, { label: 'Week', width: 12 }, { label: 'Home or away', width: 11 }, { label: 'Opponent', width: 24 }, { label: 'Points', width: 8, type: 0 }, { label: 'Points against', width: 9, type: 0 },
    of('team.best', 'Best on offense', 25), { label: 'His grade', width: 9, type: 1 }, { label: 'Best on defense', width: 25 }, { label: 'His grade', width: 9, type: 1 }], who = l => [l ? T.byId.get(l.id)?.name ?? '' : null, l?.grade ?? null];
  const unit = [{ label: 'Unit', width: 20 }, { label: 'Average grade', width: 10, type: 1, means: 'The average PFF grade of its players, each counted by how much he played.', src: 'Computed from your PFF files' }, of('unit.place', 'Place', 8, 0), { label: 'Teams', width: 8, type: 0 }];
  return [{ name: 'Players', cols, rows: parts.flatMap(x => x.list.map(p => [x.title, p.who.name, posLabel(p.pos), p.g, p.snaps || null, p.nth, p.from.replace(/^from /, ''), p.to, ...stats.map(([g, k]) => p.by[g]?.[k] ?? null), p.id])) },
    { name: 'Games', cols: game, filter: false, rows: games.map(g => [season, g.day, weekLabel(lg, g.w), g.home ? 'Home' : 'Away', team(T, lg, g.opp)?.name ?? 'Unknown', g.us, g.them, ...who(g.best.off), ...who(g.best.def)]) },
    { name: 'Units', cols: unit, filter: false, rows: units.map(u => [names[u.key], u.value, u.n, u.of]) },
    about(T, [['Team', name], ['Season', season], ['Level', LEVELS[lg]], ['Conference', confLabel(c?.[1])], ['Record', won]], [...cols, ...game, ...unit])];
}

// The comparison on screen. table: {group, players: [{name, when, place}], rows: [{col, dec, values, pct, game}]}
export function compareFile(T, { group, players, rows, facts = [] }) {
  const cols = [{ label: 'Stat', width: 46 }];
  players.forEach(p => { cols.push({ label: [p.name, p.when].filter(Boolean).join(', '), width: 20, type: 0 }); if (p.place) cols.push({ label: `${p.name}, percentile`, width: 18, type: 0 }); });
  const lines = rows.map(r => [`${r.col[2]}${r.game ? ', per game' : ''}`, ...players.flatMap((p, i) => [{ v: r.values[i], type: r.dec }, ...(p.place ? [r.pct[i] ?? null] : [])])]);
  const percentile = { label: 'Percentile', means: find('percentile').text, src: find('percentile').src };
  return [{ name: `${T.meta.groups[group].label} side by side`, cols, rows: lines, filter: false }, about(T, facts, [...(players.some(p => p.place) ? [percentile] : []), ...rows.map(r => statCol(group, r.col))])];
}

export const fileName = (...words) => `${norm(words.filter(Boolean).join(' ')).replace(/ /g, '-')}.xlsx`;
