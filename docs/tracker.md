# The player tracker

Asked for by Raichel on 2026-12-24: a college player tracker with complete history, fed by weekly PFF downloads. The mock draft stays. It runs as a normal Mac app: `docs/player-tracker-app.md`.

- **Data**: the PFF folder (`~/Downloads/pff`). College (FBS and FCS) from 2014, NFL from 2006. PFF uses one player id across college and the NFL, so a career is one page.
- **It never goes in this repo.** The repo is public and the data is licensed. `tracker/history.py` writes to the app's own folder, `~/Library/Application Support/Player Tracker/data` (`TRACKER_HOME` changes the folder before `data`). The page finds it under `/local/`, from the app or from `npm start`. Tests use made-up players.
- **Weekly**: **Get new PFF data** in the app (`tracker/get_new_data.sh`) fetches this season again and reads what changed. The older `get_pff*.sh` scripts never replace a saved file, so they miss new games in a season table or a bowl week that was saved early. It asks for the weeks of the last 16 days, and for every other week whose file is missing or was saved before the week was over, so a long break leaves no hole (`tracker/recent_weeks.py`). The files it replaces are kept in `before-last-update/`, next to `data`, until the next run, and an answer with fewer than 90% of the players of the old file is refused. The PFF key comes from the Mac's Keychain (`AFM-PFF`), so it only runs on the Mac itself. PFF cuts off its biggest college tables at times (seen 2026-12-24 on receiving by depth, 37 MB); the script then asks for the same table as a spreadsheet export, which is smaller. In Terminal, `ONLY=receiving_depth bash tracker/get_new_data.sh` fetches only the tables whose path holds that text.
- **Dates**: PFF's kickoff times are UTC. `us_day()` in `history.py` turns them into the day in the US, so a Saturday night game is on Saturday.
- **Screens**: `#players` (names), `#players/stats` (stats), `#players/latest` (latest games), `#players/drafts` (past drafts), `#players/following`, `#history/PFF_ID`, `#compare/PFF_ID,PFF_ID` (side by side). Code: `app/js/tracker.js`, `app/js/views/players.js`, `app/js/views/history.js`.
- **Schools**: PFF relabels a player's whole season with his all-star team. His school is taken from the weekly files. The all-star game stays in PFF's season totals, and the page says so.
- **Installing**: build a new `.dmg` (`mac/build.sh --dmg`) and drag the app over the old one. The data stays. The app makes the 2027 class again when the model, the boards or the code that scores it changed.

Picked by Claude, confirm later: Players opens first when the data is there; the starting minimums in Stat search (`START` in `tracker.js`); which PFF columns are kept (`GROUPS` in `history.py`).

Not done: PFF tables not used yet: screens and play action, slot detail, run direction, who covered whom, team tables.

## Team and conference filters
In the player search and in Search by stats (agreed by Raichel, 2026-12-24). Both look at one season at a time, because players transfer and schools move.
- **Conference**: PFF's own grouping for that season. Texas counts for the Big 12 until 2023 and for the SEC since 2024. "Power conferences" follows PFF too: ACC, Big 12, Big Ten, SEC, Notre Dame and, until 2023, the Pac-12. The list only offers conferences that existed at that level in that season. For NFL players it offers AFC, NFC and the divisions.
- **Team**: finds everyone who played there, not only players whose latest school it is. A full name means that team alone ("Texas" is not Texas Tech). With a season picked, he has to have been there that season.
- Names also match earlier schools: "burrow ohio state" finds Joe Burrow.
- Data: `confs` per team in `meta.json`, and the seasons in which a player changed teams at the end of his row in `index.json` (`history.py`). Code: `whereTest`, `conferences` and `teamsIn` in `app/js/tracker.js`.

## Experience and strong opponents
For finding the players of the next drafts, and for the question every scout asks first (Claude's ideas, 2026-12-25).
- **Experience**: which season of his it was, first to fourth or later, in Find a player and Search by stats. "Came from another team" finds transfers, and in the NFL trades and free agents. It counts the seasons with a snap in the files, college and NFL apart, so a redshirt year does not count. Who was already there in the first season of the files (2014 in college, 2006 in the NFL) has earlier seasons nobody can count: only a fourth or later one is sure for him, so the other three leave him out. The best freshmen: Played in 2026, 1st season, order by latest grade. Code: `nthTest` in `app/js/tracker.js`.
- **Strong opponents**: his games against power conference teams next to all the others (`app/js/splits.js`). For FCS players the strong ones are the FBS teams. The conference of that season counts. Sums and rates as in the career rows. PFF has no grade for half a season, so a grade there is the average of his game grades, weighted by his plays. All-star games are left out. It stands below the games on a player's history (One season up close), for the season you look at and for all his seasons at that level, and on its own sheets in the Excel file of his history.

## Against last season
Who broke out, and who fell off (Claude's idea, 2026-12-25). Another choice next to Totals, Per game and Single games in Search by stats.
- One row for everybody who also played the season right before, at the chosen level. A missed year in between means no row. With the level on FBS both seasons were in FBS; "All college" also has who moved up from FCS.
- Every stat shows the change (computed), with both numbers under it. Counting stats come per game, so a season in progress compares with a whole one. Only the sorted column is green or red, and never for stats that just show a role (`unmarked` in `app/js/compare.js`).
- A stat filter says which season it looks at: both, the newer one, the one before, or the change. Playing time and other counts start with both, grades and rates with the newer one. "At most 65 in the season before" next to "at least 80 in the newer season" finds the breakouts.
- The seasons in a row open both next to each other in Side by side. The Excel file has three columns per stat.
- Code: `app/js/changes.js` (tested) and `changeCell` in `app/js/ui/tracker-parts.js`.

## Careers
Who had the most yards, pressures or stops of all since 2014, and in the NFL since 2006 (Claude's idea, 2026-12-25). A choice next to Totals, Per game and Single games in Search by stats.
- One row for each player with all his seasons at the chosen level (computed). "All college" puts FBS and FCS seasons together.
- Counting stats are added up, and the rates that follow from them are worked out again, as in the career rows of a player's page. Grades and the rest have no honest total: they are the average of his seasons, each counted by the plays it is about (dropbacks for a passing grade, coverage snaps for a coverage grade). These columns carry a ø.
- "Played in" keeps everybody who played in that year, with his whole career. Team, conference and experience have to fit one season of it.
- It starts with its own minimums (`CAREER_START`). The Excel file has the first and last season, the number of seasons and the teams before.
- College files start in 2014 and NFL files in 2006, so a career that began earlier is not whole. The line above the table says so.
- Code: `app/js/careers.js` (tested).

## Single games and latest games
For the weekly update: who played well last week, and who ever had such a game (Claude's idea, 2026-12-25).
- **Single games**: a third choice next to Totals and Per game in Search by stats. One row per player and game, with the stats PFF keeps by game, their own starting minimums (`GAME_START` in `tracker.js`), a week filter, and Excel. Ties go to the better grade.
- **Latest games** (`#players/latest`): the games of the last seven days or of one week in the newest season, for the 2027 class, My Board, the players you follow or everybody. It opens on the newest games in which somebody on that list played, and says so. His overall grade in the game, the stats that say most at his position (`sayOf`), and how far the grade is above or below his whole season (computed). Players with fewer than 20 snaps come last.
- A week runs from Tuesday to Monday (`gameWeeks`), because PFF counts a whole bowl season as one week.
- **Data**: `gm-<group>.json` per season (`history.py`): the game once, then a line per player. About 20 MB more for two seasons of college games.

## One season up close
On a player's page, under Season by season (Claude's idea, 2026-12-25): what his numbers mean. Click a season, or pick it in the list.
- **Where he ranks**: his ten most telling stats with their percentile, by the same rule as Side by side (`standing` in `app/js/compare.js`).
- **Game by game**: one bar per game for any stat PFF keeps by game, with a line for his season (or his average game), over the table with the games.
- **Next to players who were drafted**: for a college season, his grades and rates next to those of the players at his position who went in round 1, in rounds 2 and 3, in rounds 4 to 7, or not at all, each with his last season at that level in which he played enough (`app/js/tiers.js`, tested). A cell has the middle player of the group and how many of them his season beats (computed), in the colors of the percentiles. The first row is the average of the rows below.
  - It compares numbers, not chances: size, speed, age, health and opponents are not in it, and the page says so. The chance to be drafted stays the draft model's job.
  - A group with fewer than 8 players joins the next one, so a kicker has only "Drafted", and FCS positions with fewer than 8 drafted players have no table. Players whose draft is not known, and prospects who missed this season, are in no group.
- **Since 2014** (`js/compare.js` `ever`): his best numbers of the season among all seasons at his position and level in the files, as a place ("12th of 1,480"). Only what is in the best tenth, six at most. Everybody needs enough plays for his own year; how much he played and how he was used is left out, and so is a number that many share.
- **Players like him**: the 20 past seasons that look most like this one, by players who have left college, with where they were drafted and their latest NFL grade. An NFL season is set against every NFL season, with the grade the year after. Next to the share drafted stands the share of everybody at his position with enough plays, so 7 of 20 can be read.
- How the match works (`app/js/similar.js`, tested): every stat counts as its distance from the average at his position in that season, so 2014 and 2026 compare. Then his grades weigh 30%, rates 26%, role 18%, workload 10%, career season 6%, conference 4% (size 6% in the NFL). Two numbers never count as more than three standard deviations apart. All of it is in `TUNING`.
- Size is left out for college seasons on purpose: it is only known for players who reached the NFL, so it would favor them and make every list look too good.

## Percentiles
"Percentiles" next to "Table" in Search by stats (Claude's idea, 2026-12-25): the same table with every number in color, for a whole position at once.
- Blue is better than the middle, orange is worse, and the small number is the percentile (computed). It is the one of Side by side and "Where he ranks": against everybody at his position, at his level, in that season, who played enough (`ranker` in `app/js/compare.js`, tested to give the same numbers). Players with too few plays stay without color.
- How much he played comes first, then the overall grade and the stats that say most at the position (`profile` in `app/js/similar.js`). Columns that only show a role are left out.
- It works for totals and per game. The Excel file gets a percentile next to every stat.
- **From the Big Board**: with one position picked, "PFF numbers of the edge rushers" opens that part of the 2027 class here.
- The position filter also has IOL, guards and centers together.

## Chart
"Chart" next to "Table" in Search by stats (Claude's idea, 2026-12-25): the players of the table as dots, one stat across and one up.
- It starts with how much he played across and what the table is sorted by up. Any two stats can be picked. It works for totals, per game, single games and against last season.
- The 2027 class is blue. "Marked in blue" switches to My Board, the players you follow or those with a note. The names go to whoever is furthest ahead of the middle in both stats together, the marked ones first, as long as no name covers another. The dashed lines are the medians (computed).
- Click a dot to open the player. On a phone the first tap shows him, the second one opens him. At most 1,500 players, the first ones of the table.
- Whole numbers (touchdowns, drops) put many players on the same spot. Such a dot grows with their number, and pointing at it says how many more there are, with four names, the marked players first.
- A saved search keeps the chart too. The same filters can be saved once as a table and again as a chart. Logic: `app/js/scatter.js` (tested), the drawing: `app/js/ui/scatter.js`.

## Saved searches
In Find a player and Search by stats, "Save this search" keeps the filters and the order under a name (Claude's idea, 2026-12-25). The saved ones stand above the filters, and the one on screen is marked. A search saved on the newest season always looks at the newest season. They are kept with your board, so Export and Import in My Board carry them. Logic: `app/js/searches.js`, the row of buttons: `app/js/ui/saved-searches.js`.

## Notes on any player
"My note" on a player's history, for anybody in the files (Claude's idea, 2026-12-25). It is saved while you write. "Show: With my note" lists everyone you wrote about, the note stands under his name there and in Following, and the Excel files carry it. A player of the 2027 class has one note: the one in his notebook on the draft page. A copy stands under his PFF id (`pffNotes` in `app/js/store.js`), and `noteOf` remembers who is who. So it stays with him when he leaves the class, and a player you noted earlier brings his note along when he comes into it. With two windows open, each one takes over what the other saves.

## A team's season
One page for a college or NFL team in one season (Claude's idea, 2026-12-25), `#roster/fbs2026.194`: level, season, PFF team id. The team names on a player's history open it. It is also in the search at the top of the window, in Find a player when you type a whole team name, on an NFL team's page, and in Games to watch.
- **How good each unit was**: the average PFF grade of its players, each counted by his plays (dropbacks, carries, routes, pass-blocking snaps, ...), and its place among all teams of that level. Teams with less than a fifth of the most plays in the files do not count. Opponents are not taken into account.
- **Players** by position with snaps, grade and the stats of that position. Whoever played less than a tenth of the most snaps on his side of the ball stands behind a button. Under the name: his how-many-th season it was, and where he came from.
- **The year after**: drafted, undrafted, at another school or team, still there, or back later. For the newest college season: who enters the 2027 draft and his place on the board.
- **Games** with the result and the best grade on each side of the ball (20 snaps or more). The record is counted from these games. NFL playoff games stand apart.
- A player traded during the season is on both teams' pages with his numbers for the whole season, because PFF's season files have one row for him. Team names without a player in the files (Division II) are no links.
- Logic: `app/js/team-season.js`, screen: `app/js/views/roster.js`, tests: `tests/team-season.test.js`.

## Past drafts
Raichel asked for a "complete history" and a "secondary player data searcher" (2026-12-24). PFF's files don't say where a player was drafted, so this comes from nflverse (Claude's idea, 2026-12-25).
- **Data**: `pipeline/draft_history.py` writes `app/data/past-drafts.json`: every pick since 2006 (and earlier ones of players who still played then) with games, seasons as the starter, Pro Bowls, All-Pro teams and career value (published by Pro Football Reference), and the birth date, size and ESPN id of 12,555 NFL players. The supplemental drafts are added by hand; the last one was in 2019 ([list](https://en.wikipedia.org/wiki/List_of_NFL_supplemental_draft_picks)).
- **Join**: by PFF's id. 151 picks since 2006 have none in nflverse, 46 of them in 2026. The app finds those by name and year (`join` in `app/js/past-drafts.js`). "Undrafted" is only said when the league's list knows him and no unmatched pick of his year has his last name.
- **Where it shows**: the "Past drafts" tab (by year, round, position, team and college, with his last college grade next to his latest NFL grade), a "Drafted" filter in both searches, the top of a player's page (pick, age, size, photo), links from the similar past prospects, and the last three drafts on a team's page.
- Games and honors are as old as the last `fetch.py`. Starters and career value of the newest class stay empty until the season is over.

## Combine results
Half of a scout's file on a player is what he ran and jumped (Claude's idea, 2026-12-25).
- **Data**: `pipeline/combine.py` writes `app/data/combine.json` from nflverse's `combine.csv` (published by Pro Football Reference): everybody at the combine since 2006, and earlier ones of players who still played then. The percentiles are computed against his position group since 2000. Outside linebackers, "DL", "DB" and "OL" go where PFF has the player.
- 2021 had no combine because of the pandemic ([NFL](https://www.nfl.com/news/nfl-memo-details-different-format-for-combine-individual-workouts-will-be-held-o)), so those are pro day results, and the pages say so.
- **Join**: by PFF's id through Pro Football Reference's. Some of those ids belong to another man of the same name, so his first NFL season has to fit, or his position when two shared a name in one year. The rest is matched by name and year in the app (`app/js/combine.js`, tested).
- **Athletic score**: the average of his percentiles, size and tests, on a 0-10 scale, with at least three tests. A fast time is a high percentile. The one on the 2027 draft pages is the same idea with the numbers you type in.
- **Where it shows**: under "Where he played" on a player's history, as "Combine" in the Past drafts tab (also the undrafted ones, every column sorts, Excel), at the end of Side by side, and on its own sheet in the Excel file of a history.
- Once a year, after the combine in March: `python3 pipeline/fetch.py --fresh && python3 pipeline/combine.py`.

## Trying it without PFF files
`python3 tools/fake_pff.py DIR` makes a made-up PFF folder of the real size: real names, teams and schedules, random grades and stats. `history.py` reads it like the real one (60 MB, 10 seconds on 4 cores), and `TRACKER_DATA=DIR/home/data npm start` shows it.

## Export to Excel
A button on the player search, Search by stats, Following, a player's page and Side by side.
- The file holds every row of the list, not only the rows on screen, in the same order. A player's page gives one sheet per kind of stat, by season and by game. Side by side gives the table on screen.
- The last sheet, "About", lists the filters, the source, the date and what every column means (`app/js/ui/glossary.js`). It also says that PFF's numbers are licensed and must not be published.
- It is a real `.xlsx`, made on the computer without a library (`app/js/xlsx.js`). A `.csv` was not used: a computer set to German reads 12.5 in it as a date.
- Code: `app/js/export.js` (what goes in, tested in `tests/export.test.js`), `app/js/ui/export.js` (button and saving).

Picked by Claude, confirm later: full stat names as headings; the PFF player id as the last column; career rows in the export of a player's page.

## Side by side
Up to four players from any season and level, with the same stats next to each other (asked for by Raichel, 2026-12-24).
- **Ways in**: the Compare button in the player search, on a player's page and on each season in Search by stats; "Compare their last college seasons" on a prospect's page, for him and his similar past players. The picks stay for as long as the tab is open, and the address holds them.
- **Seasons**: the latest one, the last college one, a career, or any single season, per player or for all at once.
- **Percentiles** (computed): against everyone at his position, at that level, in that season, with at least a fifth of the busiest player's plays (capped at the minimums in Search by stats). No percentile with fewer than 20 such players, or for a career.
- **Best value**: marked per row. Not for role and workload (`ROLE` in `app/js/compare.js`), and not for counts where fewer is better, such as drops or sacks allowed: few of them can just mean few plays, and the rate next to it carries the comparison. A rate from a small sample is never the best.
- Code: `app/js/compare.js` (logic, tested), `app/js/views/compare.js` (screen), `app/js/ui/compare-bar.js` (buttons and bar).

Picked by Claude, confirm later: four players at most; what counts as role and workload; no mark on counts where fewer is better; the chart lines up first, second and third seasons, not calendar years.

## Explanations on hover
Rest the mouse on any stat, on any screen, and a box says what it is, how it is worked out and whether high or low is good. Tab reaches headings and tiles. On a phone, tap a stat, or touch and hold it where the row is a link.
- The texts are in `app/js/ui/glossary.js`. A new tracker column needs an entry there, or `tests/glossary.test.js` fails.
- `app/js/ui/tip.js` shows them. It finds a stat by its label; set `data-tip="key"` where the label can mean two things.
- Formulas were compared with PFF's own numbers for the 2026 FBS season (computed, 2026-12-24). These match for every player checked: adjusted completion, passer rating, turnover-worthy rate, pressure to sack, drop, catch and contested rates, yards per route run, breakaway share, pass-blocking efficiency, pass-rush productivity and win rate, run stop rate, missed tackle rate, forced incompletions, net punting.
- Not an exact match: elusive rating (PFF leaves out some plays) and big-time throw rate (175 of 188 passers). Their boxes describe the idea, not an exact formula. Stops, big-time throws, turnover-worthy plays, hits and hurries follow PFF's published articles.

## Career totals and the mock draft's stats
- Career rows add up the counting stats and work out the rates that follow from them (`RATES` in `app/js/tracker.js`). Each formula gives PFF's own season number for every player checked (2026-12-24: rushing, kicking and returns over all seasons; passing, receiving and defense on a sample). Yards per coverage snap does not (PFF counts the snaps differently), so it stays blank, like grades.
- `history.py` also writes `class.json`: the 700 or so prospects of the 2027 class with their PFF seasons, and the draft model's numbers when `draft-model.json` is there (`docs/pff-model.md`). The mock draft uses it in place of `app/data/prospects.json` (`app/js/stats.js`). The free play-by-play lacks some stats: 2026 has no passing or receiving touchdowns at all. Without PFF files those show as a dash, not 0.
- The class is made again with every weekly update, so a player can leave it. My Board keeps his place, tier, notes and grades until he is back (`setClass` in `app/js/store.js`).
