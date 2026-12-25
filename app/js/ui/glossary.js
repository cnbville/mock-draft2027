// What every stat means. The hover box (ui/tip.js) reads from here, so this is the one place to edit an explanation.
//
//   TRACKER   PFF stats on the tracker screens, keyed 'group.column' (the keys in tracker/history.py)
//   TERMS     everything else, keyed by the label on screen in lower case, or by a name used in data-tip="..."
//   EXPECTED  labels that name a thing, not a stat (Team, Season). They get no box on purpose.
//   find(key) -> {title, text, src} or null
//
// Formulas marked "checked" were compared with PFF's own numbers for the 2026 FBS season and match.
// Play grades, big-time throws, turnover-worthy plays, stops, hurries and hits follow PFF's published articles.
// tests/glossary.test.js fails when a tracker column has no entry here.

import { fromPff, fromPffModel } from '../stats.js';

const PFF = 'Published by PFF';
const COUNT = 'Published by PFF; career rows are added up by this app';
const PLAYS = 'Computed from college play-by-play';
const grade = what => `PFF's grade for ${what}, 0 to 100. Every play is graded from -2 to +2, where 0 is what you would expect, and the total is put on the 0-100 scale. Higher is better. This app shows 80 and up in green and under 60 in red.`;

const depth = 'Deep means the ball travels 20 or more yards past the line of scrimmage.';
const tps = 'True pass sets leave out play action, screens, rollouts, very quick or very slow throws and rushes of three or fewer. What is left is real one-on-one pass protection.';
const manZone = 'In man coverage a defender follows one receiver; in zone he guards an area.';
const zoneGap = 'In a zone run the line moves together and the back picks the hole; in a gap run (power, counter) the hole is set and blockers pull to it.';
const ratingUp = 'The NFL passer rating formula: completions, yards, touchdowns and interceptions per attempt, from 0 to 158.3.';

export const TRACKER = {
  // offense
  'off.grade': grade('all his work on offense: passing, running, routes and blocking'),
  'off.snaps': 'Plays he was on the field for on offense. More snaps make his grades more trustworthy.',
  'off.pass_snaps': 'Offensive snaps where his team called a pass.',
  'off.run_snaps': 'Offensive snaps where his team called a run.',
  'off.pen': 'Penalties called on him on offense. Lower is better.',
  // passing
  'pass.grade': grade('his passing: the quality of each throw and decision, not the result'),
  'pass.db': 'Plays where he dropped back to pass: throws, sacks and scrambles.',
  'pass.cmp': 'Passes a teammate caught.',
  'pass.att': 'Passes thrown, including throwaways.',
  'pass.cmp_pct': 'Completions divided by attempts. Short passers score higher, so read it next to aDOT.',
  'pass.yds': 'Yards gained on his completions, including what receivers ran after the catch.',
  'pass.ypa': 'Passing yards divided by attempts. Higher is better.',
  'pass.td': 'Touchdown passes thrown.',
  'pass.int': 'Passes caught by the defense. Lower is better.',
  'pass.btt': 'Throws PFF graded +1 or better: difficult, valuable passes with excellent placement and timing, usually deep or into a tight window.',
  'pass.btt_pct': 'Big-time throws as a share of his throws. Higher is better.',
  'pass.twp': 'Plays PFF graded -1 or worse: passes a defender should have intercepted, or a careless fumble. It counts the mistake even when the defender drops the ball. Lower is better.',
  'pass.twp_pct': 'Turnover-worthy plays divided by his passing snaps. Lower is better.',
  'pass.acc_pct': 'Completions plus drops, divided by passes aimed at a receiver. Throwaways, spikes, batted balls and hits while throwing are left out, so it is about his accuracy. Higher is better.',
  'pass.adot': 'How far past the line of scrimmage his average throw travels in the air, in yards. It shows style, not quality: high means he throws deep.',
  'pass.ttt': 'Average seconds from the snap to the throw. Low means the ball comes out fast; high means he holds it or extends plays.',
  'pass.sk': 'Times he was tackled behind the line while trying to pass. Lower is better.',
  'pass.p2s': 'Sacks divided by the pressures the defense got on him. It shows how well he escapes trouble. Lower is better.',
  'pass.rtg': `${ratingUp} Higher is better. College box scores use another formula, so theirs differs.`,
  'pass.clean_grade': `${grade('his passing when no defender bothered him')} It tends to hold up better from year to year than play under pressure.`,
  'pass.press_grade': grade('his passing when he was hurried, hit or sacked'),
  'pass.press_ypa': 'Passing yards divided by attempts on plays where the defense got pressure. Higher is better.',
  'pass.blitz_grade': grade('his passing when the defense sent extra rushers (usually five or more)'),
  'pass.deep_grade': `${grade('his deep throws')} ${depth}`,
  'pass.deep_att': `Deep passes thrown. ${depth}`,
  'pass.deep_td': `Touchdowns on deep passes. ${depth}`,
  // rushing
  'rush.grade': grade('his running with the ball'),
  'rush.att': 'Times he ran with the ball.',
  'rush.yds': 'Yards gained on the ground.',
  'rush.ypa': 'Rushing yards divided by carries. Higher is better, but blocking has a big part in it.',
  'rush.td': 'Touchdowns scored on runs.',
  'rush.yaco': 'Rushing yards gained after a defender first touched him. This is the part he makes himself.',
  'rush.yaco_att': 'Yards after contact divided by carries. It depends less on blocking than yards per carry. Higher is better.',
  'rush.mtf': 'Times a defender tried to tackle him and failed, on runs and catches.',
  'rush.elu': 'Missed tackles forced per touch, times yards after contact per carry, times 100. It rates what the runner does beyond his blocking. Higher is better.',
  'rush.expl': 'Runs that gained 10 or more yards.',
  'rush.brk_pct': 'The share of his rushing yards that came on runs of 15 or more yards. High means he lives on big plays.',
  'rush.fd': 'Runs that gained a first down.',
  'rush.fum': 'Times he lost hold of the ball, whoever got it back. Lower is better.',
  'rush.long': 'His longest run, in yards.',
  'rush.zone': `Carries on zone runs. ${zoneGap}`,
  'rush.gap': `Carries on gap runs. ${zoneGap}`,
  // receiving
  'rec.grade': grade('his receiving: getting open, catching and running after it'),
  'rec.routes': 'Pass plays where he ran a route. This is his number of chances to be thrown to.',
  'rec.tgt': 'Passes thrown to him.',
  'rec.rec': 'Passes he caught.',
  'rec.yds': 'Yards gained on his catches.',
  'rec.td': 'Touchdowns scored on catches.',
  'rec.yprr': 'Receiving yards divided by routes run. It counts the plays where he was not thrown to, so it is one of the best single numbers for a receiver. Higher is better.',
  'rec.ypr': 'Receiving yards divided by catches. High means big plays; it says nothing about how often he gets the ball.',
  'rec.yac_rec': 'Yards he ran after the catch, per catch. Higher is better.',
  'rec.adot': 'How far past the line of scrimmage the average pass to him travels, in yards. High means a deep threat; low means short passes. It shows his role, not his quality.',
  'rec.catch_pct': 'Catches divided by targets. Deep receivers score lower, and bad throws count against him.',
  'rec.drop': 'Catchable passes he failed to catch. Lower is better.',
  'rec.drop_pct': 'Drops divided by catches plus drops, so only catchable balls count. Lower is better.',
  'rec.ct_tgt': 'Passes to him with a defender close enough to fight for the ball.',
  'rec.ct_pct': 'Contested catches divided by contested targets. Higher is better, but it rests on few passes and jumps from year to year.',
  'rec.mtf': 'Times a defender tried to tackle him after the catch and failed.',
  'rec.slot_pct': 'Share of his pass plays lined up in the slot, between the line and the outside receiver. It shows his role.',
  'rec.wide_pct': 'Share of his pass plays lined up as an outside receiver. It shows his role.',
  'rec.inline_pct': 'Share of his pass plays lined up next to the tackle, as a classic tight end. It shows his role.',
  'rec.rtg': `Passer rating on throws to him. ${ratingUp} Higher is better.`,
  'rec.man_grade': `${grade('his receiving against man coverage')} ${manZone}`,
  'rec.man_yprr': `Receiving yards per route run against man coverage. Higher is better. ${manZone}`,
  'rec.zone_grade': `${grade('his receiving against zone coverage')} ${manZone}`,
  'rec.zone_yprr': `Receiving yards per route run against zone coverage. Higher is better. ${manZone}`,
  'rec.deep_tgt': `Deep passes thrown to him. ${depth}`,
  'rec.deep_rec': `Deep passes he caught. ${depth}`,
  'rec.deep_yds': `Yards on his deep catches. ${depth}`,
  // blocking
  'block.pb_grade': grade('his pass blocking'),
  'block.rb_grade': grade('his run blocking'),
  'block.pb_snaps': 'Plays where he stayed in to protect the quarterback.',
  'block.rb_snaps': 'Plays where he blocked for a run.',
  'block.prs': 'Sacks, hits and hurries he gave up, added together. Lower is better.',
  'block.sk': 'Sacks PFF blames on him. Lower is better.',
  'block.hit': 'Times his man knocked the quarterback down without a sack. Lower is better.',
  'block.hur': 'Times his man rushed the throw or moved the quarterback off his spot. Lower is better.',
  'block.pbe': 'How rarely he gives up pressure, out of 100. A sack counts in full, a hit or hurry counts half, divided by his pass-blocking snaps. Higher is better.',
  'block.pen': 'Penalties called on him, such as holding and false starts. Lower is better.',
  'block.lt': 'Snaps lined up at left tackle, the outside spot that usually guards a right-handed passer\'s blind side.',
  'block.lg': 'Snaps lined up at left guard, between the center and the left tackle.',
  'block.ce': 'Snaps lined up at center, the player who snaps the ball.',
  'block.rg': 'Snaps lined up at right guard, between the center and the right tackle.',
  'block.rt': 'Snaps lined up at right tackle, the outside spot on the right.',
  'block.te': 'Snaps lined up at tight end, outside a tackle.',
  'block.tps_grade': `${grade('his pass blocking on true pass sets')} ${tps}`,
  'block.tps_pbe': `Pass-blocking efficiency on true pass sets: out of 100, a sack counts in full and a hit or hurry half. Higher is better. ${tps}`,
  'block.zone_grade': `${grade('his run blocking on zone runs')} ${zoneGap}`,
  'block.gap_grade': `${grade('his run blocking on gap runs')} ${zoneGap}`,
  // defense
  'def.grade': grade('all his work on defense: run, rush, tackling and coverage'),
  'def.snaps': 'Plays he was on the field for on defense. More snaps make his grades more trustworthy.',
  'def.rd_grade': grade('his run defense'),
  'def.pr_grade': grade('his pass rush'),
  'def.cov_grade': grade('his pass coverage'),
  'def.tk_grade': grade('his tackling: tackles made against tackles missed'),
  'def.solo': 'Tackles he made on his own, by PFF\'s count.',
  'def.ast': 'Tackles he helped a teammate make.',
  'def.stop': 'Tackles that beat the offense: a gain of 45% or less of the yards needed on first down, 60% or less on second down, or no first down on third or fourth. It is a better sign than total tackles.',
  'def.tfl': 'Tackles made behind the line of scrimmage.',
  'def.mt': 'Tackles he tried and failed to make. Lower is better.',
  'def.mt_pct': 'Missed tackles divided by all his tackle tries (solo, assisted and missed). Lower is better.',
  'def.prs': 'Sacks, hits and hurries added together. It shows a pass rusher\'s work better than sacks alone.',
  'def.sk': 'Quarterback tackled behind the line while passing. PFF gives each player a full sack when two share it, so its count can be higher than the official one.',
  'def.hit': 'Times he put the quarterback on the ground without a sack.',
  'def.hur': 'Times he affected the throw or moved the quarterback off his spot without knocking him down.',
  'def.ff': 'Times he knocked the ball loose from a player.',
  'def.tgt': 'Passes thrown at the player he was covering. Few targets on many snaps can mean quarterbacks avoid him.',
  'def.rec': 'Catches allowed in his coverage. Lower is better.',
  'def.yds': 'Yards allowed on passes into his coverage. Lower is better.',
  'def.td': 'Touchdown catches allowed in his coverage. Lower is better.',
  'def.int': 'Passes he caught from the other team.',
  'def.pbu': 'Passes he knocked down or knocked loose.',
  'def.rtg': `Passer rating on throws into his coverage. ${ratingUp} Lower is better.`,
  'def.pr_snaps': 'Plays where he rushed the quarterback.',
  'def.cov_snaps': 'Plays where he dropped into coverage.',
  'def.dl': 'Snaps lined up on the defensive line. These five position counts show where he plays.',
  'def.box': 'Snaps lined up in the box: near the line and between the tackles, where linebackers play.',
  'def.slot': 'Snaps lined up over the slot receiver (the nickel spot).',
  'def.wide': 'Snaps lined up as an outside corner.',
  'def.deep': 'Snaps lined up deep as a free safety.',
  'def.win_pct': 'Share of his pass rushes where he beat his blocker. It counts wins that came too late to reach the quarterback. Higher is better.',
  'def.prp': 'Pressure per pass rush, times 100. A sack counts in full, a hit or hurry counts half. Higher is better.',
  'def.tps_grade': `${grade('his pass rush on true pass sets')} ${tps}`,
  'def.stop_pct': 'Stops against the run divided by his run-defense snaps. A stop is a tackle that beats the offense for that down. Higher is better.',
  'def.ycs': 'Yards allowed divided by his coverage snaps. Being avoided by quarterbacks lowers it too. Lower is better.',
  'def.finc_pct': 'Share of passes into his coverage that he made incomplete himself, by breaking them up or tight coverage. Higher is better.',
  'def.man_grade': `${grade('his coverage in man')} ${manZone}`,
  'def.zone_grade': `${grade('his coverage in zone')} ${manZone}`,
  // kicking
  'kick.grade': grade('his field goals and extra points, given how hard each one was'),
  'kick.fgm': 'Field goals that went through the posts, from any distance.',
  'kick.fga': 'Field goals he tried, from any distance.',
  'kick.fg_pct': 'Field goals made divided by field goals tried. Look at the distances too: long tries pull it down.',
  'kick.m40': 'Field goals made from 40 to 49 yards.',
  'kick.a40': 'Field goals tried from 40 to 49 yards.',
  'kick.m50': 'Field goals made from 50 yards or more.',
  'kick.a50': 'Field goals tried from 50 yards or more.',
  'kick.xpm': 'Extra points made: the one-point kick after a touchdown.',
  'kick.xpa': 'Extra points he tried, made or missed.',
  'kick.ko_grade': grade('his kickoffs'),
  'kick.ko': 'Kickoffs he took to start a half or after a score.',
  'kick.ko_tb': 'Kickoffs that were not returned because they reached or went past the end zone.',
  // punting
  'punt.grade': grade('his punting: distance, hang time and placement'),
  'punt.att': 'Punts kicked.',
  'punt.avg': 'Average yards per punt from the line of scrimmage, before any return.',
  'punt.net': 'Yards per punt after taking away return yards and 20 yards for each touchback. It shows what the punt was worth. Higher is better.',
  'punt.hang': 'Average seconds the ball is in the air. More time lets his team get down the field. Higher is better.',
  'punt.in20': 'Punts that left the other team inside its own 20-yard line.',
  'punt.tb': 'Punts that went into the end zone, so the other team starts further out. Lower is better.',
  'punt.long': 'His longest punt, in yards.',
  // returns
  'ret.grade': grade('his kick and punt returns'),
  'ret.kr': 'Kickoffs he returned.',
  'ret.kr_yds': 'Yards gained on kickoff returns.',
  'ret.kr_avg': 'Kickoff return yards divided by returns. Higher is better.',
  'ret.kr_td': 'Kickoffs returned for a touchdown.',
  'ret.pr': 'Punts he returned.',
  'ret.pr_yds': 'Yards gained on punt returns.',
  'ret.pr_avg': 'Punt return yards divided by returns. Higher is better.',
  'ret.pr_td': 'Punts returned for a touchdown.',
  // special teams
  'st.grade': grade('his work on kick and punt teams, apart from kicking and returning'),
  'st.solo': 'Tackles he made on his own on special teams.',
  'st.ast': 'Special teams tackles he helped a teammate make.',
  'st.mt': 'Special teams tackles he tried and failed to make. Lower is better.',
  'st.kc': 'Snaps covering his own team\'s kickoffs.',
  'st.pc': 'Snaps covering his own team\'s punts.',
  'st.kr': 'Snaps on the kickoff return team.',
  'st.pr': 'Snaps on the punt return team.',
};

const E = (title, text, src) => ({ title, text, src });
const FILM = 'Your own grade, 1 to 10. The app never fills this in';
const TRAIT = 'Computed from his stats, not film';
const trait = (title, text) => E(title, `${text} Shown from 1 to 10: his place among drafted players at his position. 10 is the best.`, TRAIT);
const film = (title, text) => E(title, `${text} Stats can't show this, so it needs film.`, FILM);
const test = (title, text) => E(title, `${text} The percentile compares him with players at his position at past combines.`, 'Your entry; percentile computed from combines 2000-2026');
const board = (title, who) => E(title, `His rank on ${who}. 1 is the best prospect.`, 'Published by that board');

const T = {
  // ---- ranks and the draft model ----
  consensus: E('Consensus rank', 'The weighted average of the public big boards. The one that is itself the average of 170 boards counts as much as the others together. Players who said that they play on in college are left out. 1 is the best prospect.', 'Computed from the public boards'),
  cbs: board('CBS Sports rank', 'Mike Renner\'s big board at CBS Sports'),
  'consensus of 170 boards': E('Consensus of 170 boards', 'His place in the average of 170 public big boards, collected by BigBoard.cc. It ranks 767 players, about three times as many as get drafted. 1 is the best prospect.', 'Published by BigBoard.cc'),
  'consensus of 26 boards': E('Consensus of 26 boards', 'His average rank on 26 public big boards, collected by Stick to the Model. 1 is the best prospect.', 'Published by Stick to the Model'),
  'pro football network': board('Pro Football Network rank', 'Pro Football Network\'s big board'),
  buzz: board('NFL Draft Buzz rank', 'NFL Draft Buzz\'s big board'),
  pff: board('PFF rank', 'PFF\'s big board. It is older than the others'),
  'my board': E('My board', 'Where you ranked him on your own board.', 'Yours'),
  'model rank': E('Model rank', 'His rank by this app\'s draft model alone. It uses stats, size and level, never film and never the public boards. The boards are more reliable near the top.', 'Computed'),
  'expected pick': E('Expected pick', 'About where he goes if he is drafted, from his place on the public boards and the draft model. It is a rough middle, so read it as a range.', 'Computed'),
  'drafted if he declares': E('Drafted if he declares', 'The chance that a team drafts him once he enters the draft. It comes from his place on the public boards and the draft model, checked against who really was drafted in past years. A draft takes 257 players, so the chances of the whole class add up to that.', 'Computed'),
  'declares for 2027': E('Declares for 2027', 'The chance that he enters the 2027 draft and does not play another college season. Yes means it was reported: he declared, or his college seasons are up. A player has five seasons in five years, so one in his fifth year can\'t come back. For the others it goes by his place on the boards and his year in college, from who came back in past years.', 'Estimated'),
  'all-star game': E('All-star game', 'The game for draft prospects whose invitation he accepted. NFL teams watch the practices there. About three in four players on the Senior Bowl rosters since 2016 were drafted, three in ten in the first 100 picks. Of the East-West Shrine Bowl it was one in three.', 'Invitations published by All Access Football, chances computed'),
  'drafted in 2027': E('Drafted in 2027', 'The chance that he declares and is then drafted: the two chances multiplied.', 'Computed'),
  'draft ai\'s board': E('Draft AI\'s board', 'Where the mock draft\'s computer teams start him: 80% consensus and 20% model. A player on no public board starts behind everybody who is on one, in the order of the model and with about as many players at each position as the boards usually have. Each team then adds its own view.', 'Estimated'),
  'mock range': E('Mock range', 'Where he went in 8 of 10 simulated drafts. The lowest and highest tenth are left out.', 'Computed from your last simulations'),
  'round 1': E('Round 1', 'The share of simulated drafts where he was taken in round 1.', 'Computed from your last simulations'),
  'sim.drafted': E('Drafted', 'The share of simulated drafts where any team took him. It includes the chance that he stays in school.', 'Computed from your last simulations'),
  'sim.teams': E('Most likely teams', 'The teams that took him most often, with the share of simulated drafts for each.', 'Computed from your last simulations'),
  'sim.first': E('Chance to be their first pick', 'The share of simulated drafts where this team used its first pick on him.', 'Computed from your last simulations'),
  'sim.avg': E('Average pick', 'His average pick over the simulated drafts where he was taken.', 'Computed from your last simulations'),
  flags: E('Flags', 'Things to know from the data, such as few games played or one-year production. A flag is a question to check, not a verdict.', 'Computed'),
  'board.num': E('Rank', 'His rank in the order you chose for this list.', ''),
  'board rank': E('Board rank', 'His place on the draft AI\'s board: 80% consensus and 20% model. A player on no public board starts behind everybody who is on one, in the order of the model and with about as many players at each position as the boards usually have.', 'Estimated'),
  'board.gap': E('Gap between rankings', 'How many spots lie between the rankings shown on this card. A big gap means the sources disagree about him.', 'Computed'),
  diff: E('Difference', 'His consensus rank minus your rank. Plus means you like him more than the boards do; minus means less.', 'Computed from your board'),
  grade: E('Your grade', 'The average of the trait grades you gave him, 1 to 10.', 'Yours'),
  players: E('Players', 'How many players are on your board.', 'Yours'),
  'tier breaks': E('Tier breaks', 'Lines you drew to split your board into groups of similar players.', 'Yours'),
  graded: E('Graded', 'Players on your board with at least one trait grade from you.', 'Yours'),
  'with notes': E('With notes', 'Players on your board with a note from you.', 'Yours'),
  // ---- hit rates ----
  bust: E('Bust', 'Never a primary starter in the NFL.', 'Computed from the 2000-2021 drafts'),
  backup: E('Backup', '1 or 2 seasons as a primary starter.', 'Computed from the 2000-2021 drafts'),
  starter: E('Starter', '3 or 4 seasons as a primary starter.', 'Computed from the 2000-2021 drafts'),
  'good starter': E('Good starter', '5 or more seasons as a primary starter.', 'Computed from the 2000-2021 drafts'),
  'pro bowl level': E('Pro Bowl level', 'At least one Pro Bowl or All-Pro season.', 'Computed from the 2000-2021 drafts'),
  outcomes: E('What past picks became', 'How players taken around the same pick turned out, from bust (red) to Pro Bowl level (green). A range of outcomes, not a forecast for him.', 'Computed from the 2000-2021 drafts'),
  'player.comp': E('Similar past prospect', 'A drafted player at his position with close size, production, level and team strength. It shows what such players became, not what he will become.', 'Computed from the 2017-2026 drafts'),
  // ---- size and testing ----
  height: E('Height', 'His height from the school listing. The percentile compares him with players at his position at past combines: 90th means taller than 90% of them.', 'Published by his school; percentile computed'),
  weight: E('Weight', 'His weight in pounds from the school listing. The percentile compares him with players at his position at past combines: 90th means heavier than 90% of them.', 'Published by his school; percentile computed'),
  size: E('Height and weight', 'His size in feet, inches and pounds, from the NFL\'s list or, for a college player, his school\'s. School listings are often a little generous.', 'Published by his school'),
  class: E('Class', 'His year in school. Fr is freshman, So sophomore, Jr junior and Sr senior.', 'Published by his school'),
  '40-yard dash': test('40-yard dash', 'Time to run 40 yards, in seconds. It shows straight-line speed. Lower is better.'),
  'vertical jump': test('Vertical jump', 'How high he jumps from a stand, in inches. It shows leg power. Higher is better.'),
  'broad jump': test('Broad jump', 'How far he jumps forward from a stand, in inches. It shows leg power. Higher is better.'),
  'bench press': test('Bench press', 'How many times he lifts 225 pounds. It shows upper-body strength. Higher is better.'),
  '3-cone drill': test('3-cone drill', 'Time to run around three cones, in seconds. It shows bend and change of direction. Lower is better.'),
  'short shuttle': test('Short shuttle', 'Time to run 5 yards, 10 back and 5 again, in seconds. It shows quickness. Lower is better.'),
  'athletic score': E('Athletic score', 'Each test you entered as a percentile at his position, averaged and put on a 0-10 scale. 5 is average for the combine.', 'Computed from your entries and combines 2000-2026'),
  // ---- college stats from play-by-play ----
  games: E('Games', 'Games where he had at least one recorded stat. He may have played in more.', PLAYS),
  pass_comp: E('Completions', 'Passes a teammate caught.', PLAYS),
  pass_att: E('Attempts', 'Passes thrown.', PLAYS),
  comp_pct: E('Completion percentage', 'Completions divided by attempts. Higher is better, though short throws make it easier.', PLAYS),
  pass_yds: E('Passing yards', 'Yards gained on his completions.', PLAYS),
  pass_td: E('Passing touchdowns', 'Touchdown passes thrown.', PLAYS),
  pass_int: E('Interceptions thrown', 'His passes caught by the defense. Lower is better.', PLAYS),
  sacked: E('Times sacked', 'Times he was tackled behind the line while trying to pass. Lower is better.', PLAYS),
  rush_att: E('Carries', 'Times he ran with the ball.', PLAYS),
  rush_yds: E('Rushing yards', 'Yards gained on the ground.', PLAYS),
  rush_td: E('Rushing touchdowns', 'Touchdowns scored on runs.', PLAYS),
  ypc: E('Yards per carry', 'Rushing yards divided by carries. Higher is better, but blocking has a big part in it.', PLAYS),
  targets: E('Targets', 'Passes thrown to him.', PLAYS),
  rec: E('Catches', 'Passes he caught.', PLAYS),
  rec_yds: E('Receiving yards', 'Yards gained on his catches.', PLAYS),
  rec_td: E('Receiving touchdowns', 'Touchdowns scored on catches.', PLAYS),
  sh_scrimmage: E('Share of the offense', 'His share of the team\'s rushing and receiving yards. High means the offense ran through him.', PLAYS),
  sh_dominator: E('Dominator', 'His share of the team\'s receiving yards and touchdowns. It shows how much of the passing game was his, whatever the team threw. Higher is better.', PLAYS),
  sacks: E('Sacks', 'Quarterback tackled behind the line while passing. A shared sack counts as half.', PLAYS),
  sh_sacks: E('Share of team sacks', 'His sacks divided by the team\'s sacks. It shows how much of the pass rush was his.', PLAYS),
  tackles: E('Tackles', 'His solo tackles and the ones he helped with, added together.', PLAYS),
  ff: E('Forced fumbles', 'Times he knocked the ball loose from a player.', PLAYS),
  pbu: E('Passes broken up', 'Passes he knocked down or knocked loose.', PLAYS),
  ints: E('Interceptions', 'Passes he caught from the other team.', PLAYS),
  fg_made: E('Field goals made', 'Field goals he made.', PLAYS),
  fg_missed: E('Field goals missed', 'Field goals he missed or had blocked. Lower is better.', PLAYS),
  'opp. elo': E('Opponent Elo', 'The average strength of the teams he had stats against, rated before each game. 1500 is an average FBS team. A higher number means his stats came against better teams.', 'Computed from cfbfastR ratings'),
  // ---- traits from stats ----
  accuracy: trait('Accuracy', 'His completion percentage.'),
  'big-play passing': trait('Big-play passing', 'His passing yards per attempt.'),
  'avoids turnovers': trait('Avoids turnovers', 'How rarely his passes are intercepted.'),
  'avoids sacks': trait('Avoids sacks', 'How rarely his dropbacks end in a sack.'),
  mobility: trait('Mobility', 'His rushing yards per game.'),
  explosiveness: trait('Explosiveness', 'His yards per carry.'),
  workload: trait('Workload', 'His carries per game.'),
  receiving: trait('Receiving', 'His receiving yards per game.'),
  'share of offense': trait('Share of offense', 'His share of the team\'s rushing and receiving yards.'),
  hands: trait('Hands', 'Catches divided by targets. Bad throws count against him.'),
  'efficiency per target': trait('Efficiency per target', 'Receiving yards per pass thrown to him.'),
  'share of passing game': trait('Share of passing game', 'His share of the team\'s receiving production.'),
  scoring: trait('Scoring', 'His share of the team\'s receiving touchdowns.'),
  'sack production': trait('Sack production', 'His sacks per game.'),
  'share of team sacks': trait('Share of team sacks', 'His sacks divided by the team\'s sacks.'),
  'forced fumbles': trait('Forced fumbles', 'His forced fumbles per game.'),
  'coverage plays': trait('Coverage plays', 'His pass breakups and interceptions per game.'),
  'pass rush': trait('Pass rush', 'His sacks per game.'),
  'ball skills': trait('Ball skills', 'His pass breakups and interceptions per game.'),
  'share of team pass defense': trait('Share of team pass defense', 'His share of the team\'s pass breakups and interceptions.'),
  interceptions: trait('Interceptions', 'His interceptions per game.'),
  'field goal accuracy': trait('Field goal accuracy', 'Field goals made divided by field goals tried.'),
  // ---- traits that need film ----
  'arm strength': film('Arm strength', 'How hard and how far he can throw.'),
  processing: film('Processing', 'How fast he reads the defense and finds the open man.'),
  'pocket feel': film('Pocket feel', 'How well he senses the rush and moves without panic.'),
  vision: film('Vision', 'How well he sees and picks the right running lane.'),
  'pass protection': film('Pass protection', 'How well he blocks for the quarterback.'),
  'contact balance': film('Contact balance', 'How well he stays on his feet when hit.'),
  'route running': film('Route running', 'How sharply he runs routes and gets open.'),
  'release vs press': film('Release vs press', 'How well he gets off the line when a corner jams him.'),
  'after the catch': film('After the catch', 'What he does once he has the ball.'),
  'inline blocking': film('Inline blocking', 'How well he blocks next to the tackle.'),
  'pass sets': film('Pass sets', 'His footwork and position when he sets up to pass block.'),
  'hand use': film('Hand use', 'How well he uses his hands to win against the man across from him.'),
  anchor: film('Anchor', 'How well he holds his ground against a power rush.'),
  'run blocking': film('Run blocking', 'How well he moves defenders on runs.'),
  'feet and recovery': film('Feet and recovery', 'His footwork, and how well he saves a block he is losing.'),
  'awareness vs stunts': film('Awareness vs stunts', 'How well he sees rushers who swap lanes and passes them on.'),
  'get-off': film('Get-off', 'How fast he moves at the snap.'),
  bend: film('Bend', 'How low and tight he can turn the corner to the quarterback.'),
  power: film('Power', 'How well he pushes blockers back.'),
  'run defense': film('Run defense', 'How well he holds his spot and stops runs.'),
  range: film('Range', 'How much field he can cover.'),
  tackling: film('Tackling', 'How surely he brings the ball carrier down.'),
  instincts: film('Instincts', 'How fast he reads the play and goes to the ball.'),
  press: film('Press', 'How well he jams receivers at the line.'),
  'hips and transition': film('Hips and transition', 'How smoothly he turns and runs with a receiver.'),
  'long speed': film('Long speed', 'His top speed over a long run.'),
  versatility: film('Versatility', 'How many spots he can play.'),
  'leg strength': film('Leg strength', 'How far he can kick with accuracy.'),
  'hang time and distance': film('Hang time and distance', 'How long and how far his punts fly.'),
  'directional punting': film('Directional punting', 'How well he places punts near the sideline or the goal line.'),
  'snap speed and accuracy': film('Snap speed and accuracy', 'How fast and how straight his long snaps are.'),
  // ---- teams ----
  'proj.': E('Projected slot', 'Where the team is projected to pick in round 1, before trades. 1 picks first.', 'Computed from 2,000 season simulations'),
  record: E('Record', 'Wins and losses this season, and ties if there are any.', 'Published'),
  'projected wins': E('Projected wins', 'Wins so far plus the average number of wins in simulations of the games left.', 'Computed'),
  'team rating': E('Team rating', 'How many points better (+) or worse (-) than an average team it is per game. From this season\'s point margins, blended with last season.', 'Computed'),
  'first pick': E('First pick', 'The first pick the team owns in the 2027 draft, after trades.', 'Computed from the projected order'),
  picks: E('Picks', 'How many 2027 picks the team owns, with trades and the projected compensatory picks.', 'Computed; compensatory picks from NFL.com\'s projection'),
  needs: E('Needs', 'The positions the team needs most, highest first: where its roster makes it likelier than an average team to draft someone early. From pay, snaps, age, expiring deals, depth and recent picks, weighted by how real teams drafted.', 'Computed'),
  'team.need': E('Need', 'How many times as likely as an average team it is to take this position in rounds 1 and 2, going by its roster. 1 is average (half of the bar), 2 is twice as likely. High starts at 1.3, low is under 0.9. For a quarterback it counts how good and how old its own is, and who it drafted lately. In the draft room, players it already took count too.', 'Computed from real drafts'),
  'average slot': E('Average slot', 'The team\'s average round 1 slot over all season simulations.', 'Computed'),
  'likely range': E('Likely range', 'The team\'s round 1 slot in 8 of 10 season simulations. The lowest and highest tenth are left out.', 'Computed'),
  'team.slot': E('Chance of this slot', 'How often the team ended in this round 1 slot in the season simulations.', 'Computed'),
  'team.pick': E('Overall pick', 'The projected pick number, counted from the first pick of the draft. A logo shows the team it came from. Comp. is a projected compensatory pick, which the league gives to teams that lost free agents. The real ones come out in March.', 'Computed; compensatory picks from NFL.com\'s projection'),
  'team.starter': E('Current starter', 'Who plays there when he is healthy, so a hurt starter still counts: his age in 2027, the share of this season\'s snaps he played, his average pay a year and when his contract ends. Old, cheap or expiring starters raise the need.', 'Published by nflverse and OverTheCap'),
  'team.grade': E('PFF grade', 'His PFF grade on offense or defense, and his place among the regulars at his position (250 snaps or more). If he missed most of this season, it is the grade from his last season as a regular. Good starters lower the need.', 'Published by PFF, from your files'),
  'team.line': E('Record, projected wins and pick range', 'The record so far, the wins expected by the end of the season, and the round 1 slot in 8 of 10 season simulations.', 'Computed'),
  'team.future': E('2028 pick', 'A pick the team owns in the 2028 draft. R1 means round 1. A logo shows the team it came from.', 'Published trade list'),
  'age in 2027': E('Age in 2027', 'How old the quarterback is in 2027.', 'Published'),
  'signed through': E('Signed through', 'The last season on the quarterback\'s contract.', 'Published by OverTheCap'),
  epa: E('EPA per play against average', 'Expected points added: how much each of his passes and runs changed the points his team could expect to score, compared with the league\'s average quarterback. His last three seasons, the latest one counting most. With few plays it is pulled towards 0. +0.10 is among the best.', 'Computed from nflverse stats'),
  'pay as a share of the cap': E('Pay as a share of the cap', 'His average yearly pay divided by the salary cap, the most a team may spend on players.', 'Published by OverTheCap'),
  'picks in rounds 1-3': E('Early picks', 'How many players the team took in rounds 1 to 3 over the last five drafts.', 'Published'),
  'draft-day trades a year': E('Draft-day trades a year', 'How many trades the team makes during a draft, on average. Higher means more likely to move up or down.', 'Computed'),
  'team.lean': E('Position lean', 'Whether the team takes this position in rounds 1 to 3 more or less often than the league, over the last five drafts.', 'Computed'),
  '2027 cap space': E('2027 cap space', 'Money left to spend on players in 2027: an estimated salary cap minus commitments. Below zero means the team must cut costs.', 'Estimated'),
  '2027 commitments': E('2027 commitments', 'What players already under contract cost in 2027, using each contract\'s yearly average.', 'Computed from OverTheCap'),
  'man coverage': E('Man coverage', 'Share of pass plays where defenders each follow one receiver, not guard an area.', 'Computed from play charting'),
  'two-high shells': E('Two-high shells', 'Share of pass plays with two safeties deep. It guards against deep passes and leaves fewer players against the run.', 'Computed from play charting'),
  'blitz rate': E('Blitz rate', 'Share of pass plays where the defense sends extra rushers (five or more).', 'Computed from play charting'),
  '11 personnel': E('11 personnel', 'Share of plays with 1 running back, 1 tight end and 3 receivers. It is the most common NFL group.', 'Computed from play charting'),
  '12 personnel': E('12 personnel', 'Share of plays with 1 running back, 2 tight ends and 2 receivers. High means tight ends matter more here.', 'Computed from play charting'),
  offense: E('Offense', 'The kind of offense the team runs and its main run scheme.', 'Researched by hand'),
  'offense calls': E('Offense calls', 'Who calls the plays on offense.', 'Researched by hand'),
  defense: E('Defense', 'The kind of defense, its front (3-4 or 4-3) and its main coverage.', 'Researched by hand'),
  'defense calls': E('Defense calls', 'Who calls the plays on defense.', 'Researched by hand'),
  // ---- standings ----
  'from games': E('From games', 'The team\'s record in the live game results: wins, losses and ties.', 'Published by nflverse'),
  w: E('Wins', 'Games won. Type a number to replace the live one.', 'Your entry, or nflverse'),
  l: E('Losses', 'Games lost. Type a number to replace the live one.', 'Your entry, or nflverse'),
  t: E('Ties', 'Games that ended level. Type a number to replace the live one.', 'Your entry, or nflverse'),
  playoffs: E('Playoffs', 'How far the team went. Playoff teams pick 19 to 32: the later they lose, the later they pick.', 'Your entry, or simulated'),
  // ---- simulations ----
  'drafts run': E('Drafts run', 'How many full mock drafts the computer ran. More runs give steadier percentages.', 'Your setting'),
  'round 1 trades per draft': E('Round 1 trades per draft', 'Average number of trades of a round 1 pick in each simulated draft.', 'Computed from your last simulations'),
  'players taken in round 1 at least once': E('Round 1 at least once', 'How many different players went in round 1 in one or more simulated drafts.', 'Computed from your last simulations'),
  'players drafted in more than 2% of runs': E('Drafted in more than 2% of runs', 'How many players were drafted in more than 2 of every 100 simulated drafts.', 'Computed from your last simulations'),
  // ---- mock draft room ----
  'class rank': E('Class rank', 'His place on the shared board among the players who entered this draft.', 'Computed'),
  'draft.value': E('Value against class rank', 'The pick minus his class rank. Plus means he fell and the team got value; minus means they reached for him.', 'Computed'),
  'draft.stay': E('Chance from the draft AI', 'The number is the draft AI\'s own odds, from its board, each team\'s needs and the day\'s noise.', 'Computed'),
  'draft.poll': E('Who goes here', 'The draft AI\'s chance that this player is the pick, from the team\'s board, its needs and the day\'s noise.', 'Computed'),
  'draft.grade': E('Pick grade', 'His class rank against the pick, by the value chart. It goes up one step for a top-3 need and down one for a small need. A quick read, not a forecast.', 'Computed'),
  'class grade': E('Class grade', 'The value of the players taken, by class rank, against the value of the picks spent, ranked against the other 31 teams. A quick read, not a forecast.', 'Computed'),
  'draft.points': E('Trade points', 'What a pick is worth in trades, on a chart fitted to real draft-day trades from 2011 to 2025. The side with more points gets the better deal.', 'Computed'),
  'draft.scale': E('Who wins the trade', 'The gap between what you give and what you get in trade points. To the right is good for you.', 'Computed'),
  'draft.clock': E('The clock', 'Your time left on this pick, or the number of the pick being made.', ''),
  // ---- model and data ----
  'built from your pff files': E('Built from your PFF files', 'The day the app last read your PFF files. College stats, the draft model\'s ranks, traits and comparisons are as new as this.', ''),
  'data built': E('Data built', 'The day the app\'s prospect data was last rebuilt.', ''),
  'nfl standings as of': E('NFL standings as of', 'The day of the newest NFL results used for the draft order.', 'Published by nflverse'),
  'prospects in the pool': E('Prospects in the pool', 'How many college players the mock draft can choose from.', 'Computed'),
  'public big boards': E('Public big boards', 'How many published prospect rankings make up the consensus.', 'Published'),
  auc: E('AUC', 'How well the model tells drafted players from undrafted ones. Take one of each: this is how often it ranks the drafted one higher. 0.5 is a coin flip and 1 is perfect.', 'Computed on drafts the model never saw'),
  spearman: E('Rank agreement', 'How closely the model\'s order of drafted players matches the real order (Spearman). 0 is no match and 1 is perfect.', 'Computed on drafts the model never saw'),
  'about.top100': E('The model\'s top 100', 'Of the 100 players the model liked most that year, how many were drafted at all, and how many went in the first 100 picks.', 'Computed on drafts the model never saw'),
  'about.weight': E('Board weight', 'How much this board counts in the consensus. A board with weight 2 counts twice as much as one with weight 1.', 'Estimated'),
  'about.set': E('AI setting', 'A tuning number inside the draft AI. Most were set so that simulated drafts match real ones.', 'Estimated'),
  'about.picks': E('Picks', 'The range of picks this row covers.', ''),
  'about.players': E('Players', 'How many drafted players this row is based on. More players make it steadier.', 'Computed from the 2000-2021 drafts'),
  // ---- the tracker's own columns ----
  seasons: E('Seasons', 'His first and last season in the data. College goes back to 2014 and the NFL to 2006.', 'Published by PFF'),
  level: E('Level', 'FBS is the top level of college football, FCS the level below it, and NFL the pros.', 'Published by PFF'),
  snaps: E('Snaps', 'All the plays he was on the field for, over every season in the data.', COUNT),
  'latest grade': E('Latest grade', grade('all his work on offense or defense in his latest season'), PFF),
  pos: E('Position', 'The position PFF lists him at that season.', 'Published by PFF'),
  'seasons played': E('Seasons', 'How many seasons he has in the data at this level. College goes back to 2014 and the NFL to 2006.', PFF),
  'draft year': E('Draft year', 'The year he came into the NFL, by PFF\'s data.', PFF),
  g: E('Games', 'Games he played in, by PFF\'s data.', COUNT),
  age: E('Age', 'How old he is today.', 'Computed from the birth date the NFL lists'),
  'jersey number': E('Jersey number', 'The number he wore in his latest season.', PFF),
  result: E('Result', 'His team\'s result: W for a win, L for a loss and T for a tie, with his team\'s points first.', 'Published'),
  '2027 draft': E('2027 draft', 'What he does after the 2026 season, once it was reported. Enters: he declared, or his college seasons are up. Plays on in college: at his school or at another one.', 'Published by the outlet named here'),
  // ---- past drafts ----
  'draft slot': E('Drafted', 'Where he was picked: the year, the round and the overall number of the pick. Undrafted means that he reached the NFL without being picked. A line means that he never reached it, or that it is not known.', 'Published by Pro Football Reference'),
  'drafted filter': E('Drafted', 'Shows only players who went in that round, or who reached the NFL without being drafted. Players who are still in college are in neither group.', 'Published by Pro Football Reference'),
  'past.college': E('College grade', `${grade('his last college season, on the side of the ball he played most')} Your files hold college seasons since 2014, so the drafts before 2015 have none.`, PFF),
  'past.games': E('NFL games', 'Regular season games he played in, for any team.', 'Published by Pro Football Reference'),
  'past.starts': E('Seasons as the starter', 'Seasons in which he was his team\'s main starter at his position.', 'Published by Pro Football Reference'),
  'past.bowls': E('Pro Bowls', 'How often he was chosen for the Pro Bowl, the league\'s all-star game.', 'Published by Pro Football Reference'),
  'past.allpro': E('All-Pro', 'How often he made the first All-Pro team, the best player at his position in the whole league that season.', 'Published by Pro Football Reference'),
  'past.value': E('Career value', 'Pro Football Reference\'s Approximate Value for his whole career, with his best seasons counting most. It adds up, so older players have more. A starter gets about 7 for each season as the starter, a star 9 or more.', 'Published by Pro Football Reference; the usual values were computed from the 2006-2018 drafts'),
  'past.latest': E('Latest NFL grade', grade('his latest NFL season in your files'), PFF),
  'past.last': E('Last season', 'The last season in which he played in an NFL game.', 'Published by Pro Football Reference'),
  // ---- side by side ----
  percentile: E('Percentile', 'Where this season stands among players at the same position, level and season who played enough. 90th means better than 90 of 100. Where a low number is the good one, such as the drop rate, it is turned round, so high is always good.', 'Computed from your PFF files'),
  'conference filter': E('Conference', 'The conference his school was in that season, so Texas counts for the Big 12 until 2023 and for the SEC since 2024. Power conferences are the ACC, Big 12, Big Ten and SEC, Notre Dame and, until 2023, the Pac-12.', 'Published by PFF'),
  'compare.pick': E('What is compared', 'The season or career picked for this player above. Best values are marked in each row. A rate that rests on few plays can\'t be the best.', ''),
  // ---- the labels on figures ----
  published: E('Published', 'This number comes straight from a named source.', ''),
  computed: E('Computed', 'This app worked the number out from published data.', ''),
  estimated: E('Estimated', 'This number is partly a guess, because no exact data exists.', ''),
};
// The same thing under another label on screen
const SAME = {
  'cbs sports (mike renner)': 'cbs', 'nfl draft buzz': 'buzz', model: 'model rank', 'exp. pick': 'expected pick', drafted: 'drafted if he declares',
  declares: 'declares for 2027', 'middle 80% of his picks': 'mock range', player: 'players', 'tier break': 'tier breaks', pounds: 'weight',
  'proj. wins': 'projected wins', 'slot range': 'likely range', range: 'likely range', 'top needs': 'needs', 'cap space': '2027 cap space',
  'draft trades a year': 'draft-day trades a year', 'epa per play against average': 'epa', 'picks in rounds 1-3, last five drafts': 'picks in rounds 1-3',
  'drafted or not: ranking quality': 'auc', 'rank agreement of predicted and real pick': 'spearman', '26 boards': 'consensus of 26 boards', '170 boards': 'consensus of 170 boards',
  'consensus of 26 boards (stick to the model)': 'consensus of 26 boards', 'consensus of 170 boards (bigboard.cc)': 'consensus of 170 boards', pfn: 'pro football network',
};
export const TERMS = Object.fromEntries([...Object.entries(T), ...Object.entries(SAME).map(([k, v]) => [k, T[v]])]);

// Column headings that say what they are. No box.
export const EXPECTED = new Set(['', 'season', 'team', 'player', 'date', 'week', 'opponent']);

// "Record as of Dec 20" -> "record"; "Height 6-3" -> "height"; "Likely range (10-90%)" -> "likely range"
export function clean(label) {
  return String(label ?? '').replace(/[▲▼]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
    .replace(/’/g, "'").replace(/\s*\((?:10-90%|est\.|auc)\)$/, '')
    .replace(/^\d+ (?:college|nfl) seasons?$/, 'seasons played').replace(/^entered the nfl in .*/, 'draft year').replace(/^(?:drafted|undrafted) in \d{4}$/, 'draft slot').replace(/^\d+ picks? in \d+$/, 'picks')
    .replace(/^\d+'\d+" · .*/, 'size').replace(/^#\d+$/, 'jersey number').replace(/^(?:redshirt )?(?:freshman|sophomore|junior|senior|fifth.year.*|graduate.*)$/, 'class')
    .replace(/^(record) as of .*/, '$1').replace(/^(data built|built from your pff files) .*/, '$1').replace(/^(height|weight) .*/, '$1').trim();
}

// What the traits are made of when the class comes from PFF (tracker/draft_model.py, TRAITS)
const PFF_TRAIT = {
  accuracy: 'PFF\'s adjusted completion rate: catchable passes, drops included.',
  'big-play passing': 'How often he makes a big-time throw, PFF\'s name for a great deep or tight-window pass.',
  'avoids turnovers': 'How rarely he makes a turnover-worthy play, by PFF\'s count.',
  'avoids sacks': 'How rarely pressure on him ends in a sack.', mobility: 'His rushing yards per game.',
  'arm strength': 'PFF\'s grade on his deep passes. A stand-in for his arm, not a measure of it.',
  'pocket feel': 'PFF\'s passing grade under pressure.', explosiveness: 'The share of his rushing yards that came on long runs.',
  receiving: 'PFF\'s receiving grade.', 'pass protection': 'PFF\'s pass blocking grade.',
  'contact balance': 'His yards after contact per carry.', hands: 'How rarely he drops a catchable pass.',
  'route running': 'His receiving yards per route run.', 'release vs press': 'PFF\'s grade against man coverage. A stand-in: PFF\'s files don\'t split out press.',
  'after the catch': 'His yards after the catch per catch.', 'inline blocking': 'PFF\'s run blocking grade.', 'pass sets': 'PFF\'s pass blocking grade.',
  'run blocking': 'PFF\'s run blocking grade.', 'get-off': 'How often he beats his blocker when he rushes the passer (pass rush win rate).',
  power: 'How often he beats his blocker when he rushes the passer (pass rush win rate).', 'run defense': 'PFF\'s run defense grade.',
  'coverage plays': 'PFF\'s coverage grade.', 'pass rush': 'PFF\'s pass rush grade.', tackling: 'PFF\'s tackling grade.',
  instincts: 'How often he makes a stop on run plays, a tackle that leaves the offense short.', range: 'PFF\'s coverage grade.',
  press: 'PFF\'s grade in man coverage.', 'hang time and distance': 'His average hang time.', 'directional punting': 'His net yards per punt.',
};
const PFF_MODEL = {
  'mock range': 'Where he went in 8 of 10 simulated drafts. The lowest and highest tenth are left out. In tests on the 2024 to 2026 drafts the real pick fell inside such a range about 7 times in 10, so take it as a bit narrow.',
  'model rank': 'His rank by this app\'s draft model alone. It uses his last two seasons in PFF, his size and his team, never film and never the public boards. The boards are more reliable near the top.',
  'declares for 2027': 'The chance that he enters the 2027 draft and does not play another college season. Yes means it was reported: he declared, or his college seasons are up. A player has five seasons in five years, a new rule in 2026, so one in his fifth year can\'t come back. For the others it is worked out from who came back after the 2022 to 2025 seasons and could, by year in college and draft stock. About half of the likely picks did, and two in three good quarterbacks.',
};
// Where PFF counts differently from the play-by-play
const PFF_TEXT = { games: 'Games he played in.', sacks: TRACKER['def.sk'] };

export function find(key, name) {
  if (!key) return null;
  if (Object.hasOwn(TRACKER, key)) {
    const k = key.split('.')[1];
    const rate = /grade$|_pct$|^(ypa|ypr|yprr|adot|ttt|p2s|rtg|avg|net|hang|pbe|prp|ycs|elu|yac_rec|yaco_att)$|_(ypa|yprr|avg|pbe)$/.test(k) || k === 'long';
    return { title: name || key, text: TRACKER[key], src: rate ? PFF : COUNT };
  }
  const k = Object.hasOwn(TERMS, key) ? key : clean(key);
  const e = Object.hasOwn(TERMS, k) ? TERMS[k] : null;
  if (e && fromPffModel()) {
    if (Object.hasOwn(PFF_TRAIT, k)) return { ...trait(e.title, PFF_TRAIT[k]), src: 'Computed from your PFF files' };
    if (Object.hasOwn(PFF_MODEL, k)) return { ...e, text: PFF_MODEL[k], src: k === 'model rank' ? 'Computed from your PFF files' : e.src };
  }
  if (e?.src !== PLAYS || !fromPff()) return e;
  return { ...e, text: PFF_TEXT[k] ?? e.text, src: k.startsWith('sh_') || k === 'tackles' ? 'Computed from your PFF files' : 'Published by PFF' };
}
