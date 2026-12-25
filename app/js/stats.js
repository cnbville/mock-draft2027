// Where the mock draft's prospects come from. With the user's PFF files on this computer (tracker/history.py), their stats,
// model numbers, traits and comparisons are made from PFF. Without them they are the free play-by-play in app/data/prospects.json, which lacks some stats altogether
// in some seasons (2026 has no passing touchdowns, for example): those show as unknown, never as 0.
import { LEARNED, QB_ROUNDS } from './ai/model.js';

const SHARES = { rec_td: 'sh_dominator', sacks: 'sh_sacks' };
const CHECK = ['pass_td', 'rush_td', 'rec_td', 'pass_int', 'sacks', 'ints', 'pbu', 'ff', 'fg_made'];

let pff = false, pffModel = false;
export const fromPff = () => pff;
export const fromPffModel = () => pffModel; // the model, traits and comparisons too

// Stats that are 0 for every prospect of a season were not recorded. Pure, tested in tests/stats.test.js.
export function blankMissing(prospects) {
  const seen = new Map();
  for (const p of prospects) for (const s of p.seasons ?? []) {
    const t = seen.get(s.season) ?? { n: 0 };
    t.n++;
    for (const k of CHECK) t[k] = Math.max(t[k] ?? 0, s[k] ?? 0);
    seen.set(s.season, t);
  }
  return s => {
    const t = seen.get(s.season), out = { ...s };
    for (const k of CHECK) if (t.n >= 50 && t[k] === 0) { out[k] = null; if (SHARES[k]) out[SHARES[k]] = null; }
    return out;
  };
}

// Weights fitted for an older draft AI lack what it has learned since, such as what a quarterback's situation does, or come from past drafts with
// mistakes in them. The free version's do better then.
const upToDate = ai => ai?.learned >= LEARNED && QB_ROUNDS.every(r => `qb|${r}` in (ai.weights ?? {}));

// cls: tracker/history.py's class.json, or null. With the PFF model it also brings the AI teams' weights and the test report. It also says
// how good each NFL team's starters are, by their PFF grades: a need fact for the AI teams, and a grade next to the starter's name.
export function useStats(D, cls) {
  pff = !!cls;
  pffModel = !!cls?.model;
  if (cls) { D.prospects = cls.prospects; D.class_built = cls.built; }
  if (upToDate(cls?.model?.ai)) D.ai_model = cls.model.ai;
  if (pffModel) D.model_report = { ...cls.model.report, pff: true, built: cls.model.built };
  for (const [t, team] of Object.entries(D.teams?.teams ?? {})) for (const [g, n] of Object.entries(team.needs ?? {})) {
    n.level = cls?.nfl?.level[t]?.[g];
    for (const s of n.starters ?? []) {
      s.grade = cls?.nfl?.grades[s.pff];     // [grade, season, rank at his position, of how many]
      if (s.grade) s.quality = 1 - (s.grade[2] - 0.5) / s.grade[3];     // what he is worth in a trade
    }
  }
  const blank = blankMissing(D.prospects.filter(p => !p.pff));
  for (const p of D.prospects) if (!p.pff) p.seasons = (p.seasons ?? []).map(blank);
}
