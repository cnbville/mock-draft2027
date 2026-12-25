// Who is still on the board when a pick comes up, from the last simulations (computed). Pure, tests/draft-sims.test.js.
//
//   stillThere(sims, i, overall)       the share of the drafts in which player i entered and nobody had taken him before that pick, or null
//                                      when the run didn't keep it (one from an older version)
//   bestLeft(sims, order, overall, o)  [{i, there}]: the first `many` of a list of players (best first) who are there in at least `least` of them,
//                                      but in fewer than `under`

export function stillThere(sims, i, overall) {
  const { entered, went } = sims.summary[i];
  if (!went) return null;
  let gone = 0;
  for (let k = 0; k < went.length && went[k] < overall; k += 2) gone += went[k + 1];
  return Math.max(0, entered - gone / sims.n);
}

export function bestLeft(sims, order, overall, { least = 0.1, under = 2, many = 12 } = {}) {
  const out = [];
  for (const i of order) {
    const there = stillThere(sims, i, overall);
    if (there != null && there >= least && there < under && out.push({ i, there }) === many) break;
  }
  return out;
}
