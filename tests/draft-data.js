// The app's own data and a new draft on it, for the tests of the mock draft engine. They stand in four files so they can run side by side.
import fs from 'node:fs';
import * as D from '../app/js/draft.js';

const j = f => JSON.parse(fs.readFileSync(new URL(`../app/data/${f}.json`, import.meta.url)));
export const prospects = j('prospects'), teams = j('teams'), chart = j('value_chart');
// The app's own model and trade market, so the tests check what the page runs.
export const model = j('ai_model'), market = j('trade_market');
export const draft = o => D.newDraft({ prospects, teams, chart, model, market, ...o });
