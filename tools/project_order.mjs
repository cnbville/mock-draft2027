// The projected draft order for pipeline/nfl.py, worked out by the page's own code (app/js/standings.js), so both agree.
// stdin: { games, teams, season }. stdout: { order, teams: { rating, slot ranges, projected wins, record, ... }, sims }.
import fs from 'node:fs';
import { project } from '../app/js/standings.js';

process.stdout.write(JSON.stringify(project(JSON.parse(fs.readFileSync(0, 'utf8')))));
