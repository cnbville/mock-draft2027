// Which college stats the mock draft screens show. With the user's PFF files on this computer (tracker/history.py) they
// are PFF's. Without them they are the free play-by-play in app/data/prospects.json, which lacks some stats altogether
// in some seasons (2026 has no passing touchdowns, for example): those show as unknown, never as 0.
// The draft model and the AI teams don't read these: they use the rankings the pipeline built.
const SHARES = { rec_td: 'sh_dominator', sacks: 'sh_sacks' };
const CHECK = ['pass_td', 'rush_td', 'rec_td', 'pass_int', 'sacks', 'ints', 'pbu', 'ff', 'fg_made'];

let pff = false;
export const fromPff = () => pff;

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

export function useStats(D, pffSeasons) {
  pff = !!pffSeasons;
  const blank = blankMissing(D.prospects);
  for (const p of D.prospects) {
    const own = pffSeasons?.[p.id];
    const elo = new Map((p.seasons ?? []).map(s => [s.season, s.opp_elo]));
    p.pff = !!own;
    p.seasons = own ? own.map(s => ({ ...s, opp_elo: elo.get(s.season) ?? null })) : (p.seasons ?? []).map(blank);
  }
}
