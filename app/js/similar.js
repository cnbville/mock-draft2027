// Players like him: the past seasons that look most like one of his, by PFF's numbers for his position (computed). Pure, tests/similar.test.js.
//
//   profile(group, pos)         what a season at that position is made of, or null for stats that say too little (snap counts, special teams):
//                               {good, made: stat keys, style, load: [row => number], show: the columns to print, also: other stat groups it needs}
//   alike(rows, me, opts)       the closest seasons, one per player, best first: [{row, match}]. rows and me: {id, pos, g, season, lg, v, x}, with
//                               x: {group: the same season's stats in another group}. match: 100 = the same in everything, two random players ~40.
//                               opts: {group, extra(row): {stage, height, weight, tier}, fits(row): may he be in the list}
//
// Every stat counts as the distance from the average player at his position that season, in standard deviations, so 2014 and 2026 compare
// although the game changed. Then the parts of the profile are weighed. No part decides alone, and one odd number can't either.
import { sample } from './compare.js';

export const TUNING = {
  // How well he played, what he made of his plays, how he was used, how much he played, which season of his career, size, and power or smaller conference
  blend: { good: 0.3, made: 0.26, style: 0.18, load: 0.1, stage: 0.06, size: 0.06, tier: 0.04 },
  far: 3,             // two numbers never count as more than this many standard deviations apart
  unknown: 1.5,       // the squared distance when his size is known and the other one's is not: a little under two random players (2)
  stage: 1.2, height: 2, weight: [[215, 11], [260, 14], [Infinity, 18]],      // standard deviations: career season, inches, pounds up to that weight (computed from the class)
};

const is = k => r => r.v[k], per = k => r => (r.v[k] == null ? null : r.v[k] / r.g);
const share = (k, all) => r => { const n = all.reduce((a, x) => a + (r.v[x] ?? 0), 0); return n ? (r.v[k] ?? 0) / n : null; };
// The same for another stat group. Somebody who isn't in it did nothing there
const of = (group, f) => r => (r.x?.[group] ? f({ v: r.x[group], g: r.g }) : 0);
const LINE = ['lt', 'lg', 'ce', 'rg', 'rt', 'te'], FIELD = ['dl', 'box', 'slot', 'wide', 'deep'];
const used = [...FIELD.map(k => share(k, FIELD)), r => (r.v.snaps ? (r.v.pr_snaps ?? 0) / r.v.snaps : null)], front = { good: ['pr_grade', 'rd_grade', 'tk_grade'], made: ['win_pct', 'prp', 'stop_pct', 'mt_pct'], show: ['pr_grade', 'rd_grade', 'win_pct', 'prs'] };
const back = { good: ['cov_grade', 'rd_grade', 'tk_grade', 'man_grade', 'zone_grade'], made: ['ycs', 'finc_pct', 'rtg', 'mt_pct'], show: ['cov_grade', 'rd_grade', 'ycs', 'finc_pct'] };
const DEFENSE = { ED: front, DI: front, CB: back, S: back, LB: { good: ['rd_grade', 'cov_grade', 'pr_grade', 'tk_grade'], made: ['stop_pct', 'mt_pct', 'ycs', 'finc_pct'], show: ['rd_grade', 'cov_grade', 'stop_pct', 'mt_pct'] } };
const PROFILE = {
  pass: { good: ['grade', 'clean_grade', 'press_grade', 'deep_grade'], made: ['ypa', 'acc_pct', 'btt_pct', 'twp_pct', 'p2s'], style: [is('adot'), is('ttt'), of('rush', per('att')), of('rush', per('yds'))], load: [per('db')],
    show: ['grade', 'ypa', 'btt_pct', 'twp_pct'], also: ['rush'] },
  rush: { good: ['grade'], made: ['ypa', 'yaco_att', 'elu', 'brk_pct'], style: [share('zone', ['zone', 'gap']), of('rec', per('routes')), of('rec', per('tgt'))], load: [per('att')], show: ['grade', 'ypa', 'yaco_att', 'elu'], also: ['rec'] },
  rec: { good: ['grade', 'man_grade', 'zone_grade'], made: ['yprr', 'yac_rec', 'ypr', 'ct_pct', 'drop_pct'], style: [is('adot'), is('slot_pct'), is('inline_pct')], load: [per('routes'), per('tgt')], show: ['grade', 'yprr', 'adot', 'slot_pct'] },
  block: { good: ['pb_grade', 'rb_grade', 'tps_grade', 'zone_grade', 'gap_grade'], made: ['pbe', 'tps_pbe'], style: LINE.map(k => share(k, LINE)), load: [per('pb_snaps'), per('rb_snaps')], show: ['pb_grade', 'rb_grade', 'pbe', 'prs'] },
  kick: { good: ['grade', 'ko_grade'], made: ['fg_pct'], style: [share('a50', ['fga'])], load: [per('fga')], show: ['grade', 'fg_pct', 'fga', 'm50'] },
  punt: { good: ['grade'], made: ['avg', 'net', 'hang'], style: [], load: [per('att')], show: ['grade', 'avg', 'net', 'hang'] },
};
export function profile(group, pos) {
  if (group === 'def') return DEFENSE[pos] ? { style: used, load: [per('snaps')], also: [], ...DEFENSE[pos] } : null;
  const p = PROFILE[group];
  if (!p) return null;
  // A tight end's blocking is half his job
  if (group === 'rec' && pos === 'TE') return { ...p, style: [...p.style, of('block', per('rb_snaps')), of('block', is('rb_grade'))], also: ['block'] };
  return { also: [], ...p };
}

const PARTS = ['good', 'made', 'style', 'load'];
const spread = w => TUNING.weight.find(([to]) => w <= to)[1];

export function alike(rows, me, { group, extra = () => ({}), fits = () => true } = {}) {
  const p = profile(group, me.pos);
  if (!p) return [];
  const read = Object.fromEntries(PARTS.map(k => [k, p[k].map(f => (typeof f === 'string' ? is(f) : f))]));
  // The average and the spread of every stat, by season, among those who played enough
  const years = new Map(), norms = new Map(), at = r => `${r.lg}${r.season}`;
  for (const r of rows) if (r.pos === me.pos) years.get(at(r))?.push(r) ?? years.set(at(r), [r]);
  const enough = new Map([...years].map(([y, list]) => { const { key, min } = sample(list, group); return [y, list.filter(r => r.v[key] >= min)]; }));
  const normsOf = y => {
    if (!norms.has(y)) {
      norms.set(y, Object.fromEntries(PARTS.map(k => [k, read[k].map(f => {
        const v = (enough.get(y) ?? []).map(f).filter(Number.isFinite), mean = v.reduce((a, b) => a + b, 0) / v.length;
        return v.length < 8 ? null : { mean, sd: Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) };
      })])));
    }
    return norms.get(y);
  };
  const place = r => { const n = normsOf(at(r)); return Object.fromEntries(PARTS.map(k => [k, read[k].map((f, i) => { const v = f(r); return n[k][i]?.sd > 1e-9 && Number.isFinite(v) ? (v - n[k][i].mean) / n[k][i].sd : null; })])); };
  const apart = (a, b) => Math.min(TUNING.far, Math.abs(a - b)) ** 2, mine = place(me), my = extra(me), w = TUNING.blend, best = new Map();
  if (!mine.good.some(v => v != null)) return [];
  for (const [, list] of enough) {
    for (const r of list) {
      if (r.id === me.id || !fits(r)) continue;
      const his = place(r), x = extra(r);
      let sum = 0, all = 0;
      const add = (weight, d) => { sum += weight * d; all += weight; };
      for (const k of PARTS) {
        const d = mine[k].map((v, i) => (v == null || his[k][i] == null ? null : apart(v, his[k][i]))).filter(v => v != null);
        if (d.length) add(w[k], d.reduce((a, b) => a + b, 0) / d.length);
        else if (k === 'good') { sum = Infinity; break; }
      }
      if (my.stage && x.stage) add(w.stage, apart(my.stage / TUNING.stage, x.stage / TUNING.stage));
      if (my.tier != null && x.tier != null) add(w.tier, my.tier === x.tier ? 0 : 2);
      if (my.weight) add(w.size, x.weight ? (apart(my.weight / spread(my.weight), x.weight / spread(my.weight)) + apart(my.height / TUNING.height, x.height / TUNING.height)) / 2 : TUNING.unknown);
      const match = 100 * Math.exp(-0.5 * sum / all);
      if (match > (best.get(r.id)?.match ?? 0)) best.set(r.id, { row: r, match });
    }
  }
  return [...best.values()].sort((a, b) => b.match - a.match);
}
