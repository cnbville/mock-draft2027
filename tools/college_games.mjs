// The college games still to come for pipeline/college_games.py, read by the page's own code (app/js/college-games.js), so both agree.
// stdin: cfbfastR's schedule file of the season. stdout: [game].
import fs from 'node:fs';
import { parseSchedule, toCome } from '../app/js/college-games.js';

process.stdout.write(JSON.stringify(toCome(parseSchedule(fs.readFileSync(0, 'utf8')))));
