// Whole careers for Search by stats: one row for each player, with all his seasons at one level put together (computed). Pure except for reading the
// files, tests/careers.test.js.
//
//   careers(T, group, picks)    one row for everybody who played in one of the picked seasons: {id, pos, team, lg, season (his newest), first (his first season), g,
//                               seasons: [his rows of tracker.js leaders(), newest first], v: {key: value}}. picks: [{lg, season}]
//   together(rows, group, cols) the same from those rows (pure). Counting stats are added up, and the rates that follow from them are worked out again (tracker.js
//                               totals()). Everything else, such as a grade, is the average of his seasons, each counted by the plays it is about
//   isAverage(group, col, cols) is this column such an average?
//   CAREER_START                where the list starts, so three good throws don't top it
import { leaders, totals } from './tracker.js';

export const CAREER_START = {
  pass: { min: ['db', 400], sort: 'yds' }, rush: { min: ['att', 150], sort: 'yds' }, rec: { min: ['tgt', 100], sort: 'yds' }, block: { min: ['pb_snaps', 600], sort: 'pb_grade' },
  def: { min: ['snaps', 800], sort: 'prs' }, off: { min: ['snaps', 800], sort: 'grade' }, kick: { min: ['fga', 25], sort: 'fgm' }, punt: { min: ['att', 60], sort: 'net' },
  ret: { min: ['kr', 20], sort: 'kr_yds' }, st: { min: ['kc', 150], sort: 'grade' },
};

// The plays a rate or grade is about, by stat group. '': all the others of the group. Several are added up: a punt returner may have no kick
// return at all, and a long snapper is never on the kickoff team
const PLAYS = {
  off: { '': 'snaps' }, pass: { '': 'db', adot: 'att', acc_pct: 'att', btt_pct: 'att', deep_grade: 'deep_att' }, rush: { '': 'att' },
  rec: { '': 'routes', yac_rec: 'rec', adot: 'tgt', ct_pct: 'ct_tgt', rtg: 'tgt' }, block: { '': 'pb_snaps', rb_grade: 'rb_snaps', zone_grade: 'rb_snaps', gap_grade: 'rb_snaps' },
  def: { '': 'snaps', pr_grade: 'pr_snaps', win_pct: 'pr_snaps', prp: 'pr_snaps', tps_grade: 'pr_snaps', cov_grade: 'cov_snaps', ycs: 'cov_snaps', finc_pct: 'cov_snaps', man_grade: 'cov_snaps', zone_grade: 'cov_snaps' },
  kick: { '': ['fga', 'xpa'], ko_grade: 'ko' }, punt: { '': 'att' }, ret: { '': ['kr', 'pr'] }, st: { '': ['kc', 'pc', 'kr', 'pr'] },
};
const averages = new Map();
export function isAverage(group, col, cols) {
  if (!averages.has(cols)) averages.set(cols, new Set(totals([cols.map(() => 1), cols.map(() => 1)], cols, group).flatMap((v, i) => (v == null ? [cols[i][0]] : []))));
  return averages.get(cols).has(col[0]);
}

export function together(rows, group, cols) {
  const his = new Map(), keys = cols.map(c => c[0]), mean = cols.map(c => (isAverage(group, c, cols) ? [PLAYS[group]?.[c[0]] ?? PLAYS[group]?.['']].flat() : null));
  for (const r of rows) { const l = his.get(r.id); if (l) l.push(r); else his.set(r.id, [r]); }
  return [...his.values()].map(list => {
    const seasons = list.length < 2 ? list : list.sort((a, b) => b.season - a.season), last = seasons[0], one = { id: last.id, pos: last.pos, team: last.team, lg: last.lg, season: last.season, first: seasons.at(-1).season, seasons };
    if (seasons.length === 1) return { ...one, g: last.g, v: last.v };
    const sum = totals(seasons.map(r => keys.map(k => r.v[k])), cols, group), v = {};
    keys.forEach((k, i) => {
      if (!mean[i]) { v[k] = sum[i]; return; }
      let total = 0, plays = 0;
      for (const r of seasons) { const n = mean[i].reduce((a, m) => a + (r.v[m] ?? 0), 0); if (r.v[k] != null && n > 0) { total += r.v[k] * n; plays += n; } }
      v[k] = plays ? total / plays : null;
    });
    return { ...one, g: seasons.reduce((a, r) => a + (r.g ?? 0), 0), v };
  });
}

export async function careers(T, group, picks) {
  const levels = new Set(picks.map(p => p.lg)), years = new Set(picks.map(p => `${p.lg}${p.season}`));
  const rows = together(await leaders(T, group, T.meta.seasons.filter(s => levels.has(s.lg))), group, T.meta.groups[group].cols);
  return rows.filter(r => r.seasons.some(s => years.has(`${s.lg}${s.season}`)));
}
