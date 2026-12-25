// The college games still to come for pipeline/college_games.py, read by the page's own code (app/js/college-games.js), so both agree.
// stdin: cfbfastR's schedule file of the season. stdout: {rows: games in the whole file, games: [game]}.
import fs from 'node:fs';
import { parseSchedule, toCome } from '../app/js/college-games.js';

const all = parseSchedule(fs.readFileSync(0, 'utf8'));
process.stdout.write(JSON.stringify({ rows: all.length, games: toCome(all) }));
