// State shared between views: the latest simulation run (ui/sims-run.js). running: a promise while one is going. listeners hear
// { progress: 0 to 1 } and { done: true, stopped, n, enough }.
export const shared = { sims: null, running: null, listeners: new Set() };
