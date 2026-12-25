# Mock Draft 2027: the plan

A front-office draft room for the real 2027 NFL draft. It is its own project, fully separate from AFM (Raichel, 2026-10-15). It shares no code with AFM.

Written 2026-10-15, built the same night (see "Build status" at the end). Raichel asked for the build to start straight away and not pause for decisions. So every open choice below was **picked by Claude, confirm later**. Each one says what was picked and why. Change any of them and the build follows.

How figures are labelled:
- **Published**: a real figure, with its source.
- **Computed**: computed here from real data (named).
- **Estimated**: Claude's guess, to be checked.

## 1. What it does

1. **Prospect pool.** Every real college player who can enter the 2027 draft, with a profile page.
2. **Scouting.** Stats by season, stats adjusted for context, stat-based trait estimates, size scores (athletic scores once the combine is in), past-player comparisons, risk flags.
3. **Prediction.** A model trained on past drafts: where a player is likely to go, and what players drafted there became (bust, backup, starter, good starter, Pro Bowl level).
4. **Pick value.** A value for every pick, computed from what real picks produced, next to the classic Jimmy Johnson chart.
5. **Your board.** Your own ranking, tiers, notes and trait grades, next to the public boards and the model's board. Saved in the browser, exportable to a file.
6. **Teams.** All 32 teams with roster holes, cap commitments, their real 2027 picks (with trades) and a projected draft order from the 2026 season so far.
7. **Draft day.** A full 7-round mock. You pick for any team; the AI picks for the rest using needs, position value, its own board, its draft habits and some chance of a reach. Trades up and down, a live board, position runs, and the undrafted free agent rush.
8. **Many drafts.** Run hundreds of mocks at once to see each prospect's range and likely teams.
9. **Games to watch.** The college games still to come with the 2027 class on both sides, the playoff rounds whose teams are not known yet, who sits out his bowl game and why, and the all-star games.

Later (planned, not in tonight's build): class grades after the real draft, results tracking over the years, and your scouting accuracy.

## 2. Data sources (honest)

All free and open. What tonight's network allowed is noted.

| What | Source | Notes |
|---|---|---|
| College play-by-play player stats 2013-2026 (passes, targets, catches, rushes, sacks, interceptions, breakups, forced fumbles, kicks) | cfbfastR-data on GitHub (built from CFBD and ESPN) | Updated weekly in season. **No tackles, pressures or snaps**, so linemen and linebackers have thin stats. |
| College rosters 2013-2026 (position, class, height, weight, hometown, photo link) | cfbfastR-data | Class year comes from ESPN. Listed heights and weights are the school's. |
| College schedules and team strength (Elo) | cfbfastR-data | Used for opponent strength. |
| Past drafts 1980-2026 with careers (seasons started, Pro Bowls, All-Pro, career value) | nflverse `draft_picks` | Career value is Pro Football Reference's "Approximate Value" (AV). |
| Combine 2000-2026 | nflverse `combine` | For percentiles and comparisons. |
| NFL rosters, snaps and contracts | nflverse (contracts from OverTheCap) | Cap numbers are estimated from contract averages. |
| NFL 2026 games and results, pick trades | nflverse `nfldata` | Trades are listed up to April 2026. |
| Public big boards | Since 2026-12-25: the consensus of 170 boards (BigBoard.cc, 2026-12-23), of 26 boards (Stick to the Model, 2026-12-22), CBS Sports Mike Renner (2026-12-09) and Pro Football Network (2026-12-14). The older lists only say who rose and fell. | Copied from the public pages. Links and weights: `docs/data.md`. |
| College Football Data API directly, PFF grades, film, medicals, interviews, Pro Football Reference pages | **Not available** | The CFBD API and most sports sites were blocked by tonight's network. PFF grades and film are never free. |

## 3. How each part works

### 3.1 The prospect pool
- **Eligible** (published NFL rule): three years out of high school. Picked by Claude: a player is eligible if his 2026 roster class is junior or senior, or he appears on a 2024 roster (so a redshirt sophomore counts).
- Players with a season left who haven't said what they do are marked "may stay in college" until the deadline: 19 January 2027, or 28 January for players in the national championship game (published: NFL Operations calendar, read 2026-12-24; the July list on NFL.com still had 13 and 29 January, marked tentative). Teams get the list of approved underclassmen the day after.
- The pool shown is every board player plus the likeliest picks behind them, filled in real draft proportions per position until about 540 should enter (about 700 players).
- **Chance to declare** (new 2026-12-24): who declared or said he stays is published, one line per player with its source in `data/decisions-2027.csv`. Who stays is left out. For the others it is computed from who came back after the 2022 to 2025 seasons (`docs/pff-model.md`). Since 2026 a player has five seasons in five years, so a senior in his fourth year can come back too. Each simulated draft draws who declares.

### 3.2 Context-adjusted stats
From the play-level data, per player season:
- Totals and per-game numbers.
- **Share of team output** ("dominator" style, published concept): his share of team receiving yards and touchdowns, rushing yards, sacks, takeaways.
- **Opponent strength**: his production in each game weighted by the opponent's Elo before the game (computed). Production against good teams counts more.
- **Level**: Power 4, Group of 5 and FCS are kept apart; the model learns how much each level's production is worth from past drafts (computed).
- **Age proxy**: class year. True ages aren't in the data. **Breakout year** (first season above a share threshold) is shown for receivers, backs and tight ends.
- **Games played** by season.

### 3.3 Trait estimates
Each position has the traits a scout grades. Where the stats say something, the trait gets a stat estimate labelled "from stats, not film" (for example: catch rate and yards per target for hands and separation; sack and breakup rates for pass rush and coverage). Traits stats can't see (a lineman's hand use, a corner's hips) show "film only". You fill in your own grade, which replaces the estimate on your board. Claude never invents film grades.

### 3.4 Size and athletic scores
- **Size score** now: height and weight as percentiles at the player's position among combine invitees 2000-2026 (computed).
- **Athletic score** after the combine: a RAS-style score (published concept by Kent Lee Platte, computed our own way): each test as a percentile at his position, averaged. You can type combine and pro day numbers into a player's page and the score updates.

### 3.5 Comparisons
Each prospect is matched to past drafted players (2014-2026) at the same position with the closest size, production shares, level and class. The page shows the five closest and what they became. A comparison is a range of outcomes, not one name.

### 3.6 Risk flags
Computed from the data: low games played in a season (could be injury, suspension or depth; the data can't say which), one-year production, small sample, a move between positions, a move between levels, an older class. Character and injury reports are **not** auto-filled: you can add them by hand with a link. Missing info shows as "no public reports in this tool", never as clean.

### 3.7 The draft position model
- Trained on the 2015-2026 drafts (computed): every player in his last college season, drafted or not. It learns what got players drafted and how early: position, production shares, opponent strength, level, team strength, size, class, and how many productive seasons.
- Gives each prospect a chance of being drafted and an expected pick. The app shows both together with his place on the public boards (new 2026-12-24, `docs/pff-model.md`, "Chance to be drafted, and where").
- Tested on drafts it didn't see (trained on 2017-2023, tested on 2024-2026): drafted-or-not AUC 0.94, but only 0.36 rank agreement on where drafted players went, and 0.74 for tackles (no lineman stats). It is a second opinion; the boards lead. Details in `docs/model-report.md`.

### 3.8 The hit-rate model
- Built on the 2000-2021 drafts (computed; later drafts are too recent to judge careers).
- Outcomes, picked by Claude: **bust** (0 seasons as a primary starter), **backup** (1-2), **starter** (3-4), **good starter** (5+), **Pro Bowl level** (at least one Pro Bowl or All-Pro). Seasons started is Pro Football Reference's count.
- Chances are smoothed by pick and position group, so "an edge rusher taken around pick 20" has its own numbers.

### 3.9 Pick value chart
- **Computed:** the average career value (AV) each pick produced 2000-2019, smoothed and forced to fall pick by pick, scaled so pick 1 = 3000 points. It is much flatter than the old chart: pick 32 is worth 57% of pick 1 (Jimmy Johnson: 20%).
- Shown next to the Jimmy Johnson chart of the 1990s, as published (every value checked on 2026-12-25; it ends at pick 224, later picks count as 1 here).
- Future-year picks: worth about one round less (published rule of thumb).

### 3.10 Teams, picks and order
- **Draft order**: the 2026 season so far plus the rest simulated 2,000 times from each team's point margin so far, blended with last season (computed). Non-playoff teams pick 1-18 by record; playoff teams 19-32 by how far they go. The page shows each team's likely range.
- **Live standings** (added 2026-10-21): the app re-projects the order itself each time it opens, from nflverse's `games.csv` fetched live (free, no key; `app/js/standings.js`, the same model as `pipeline/nfl.py`). Ties go to the weaker strength of schedule, and from round 2 on tied teams take turns (published rules; the order of all seven rounds comes out right for the drafts of 2021 to 2026). If the fetch fails it uses the games this computer last fetched, or the games built into `teams.json`, whichever is newer. The Standings screen (`#standings`) lets you enter a team's W-L-T and, after the season, its playoff result; your record replaces the team's until the games show more games than it. Real playoff results in the data are used once played.
- **Pick ownership**: published, every 2027 and 2028 pick that is not with its own team stands in `data/pick-owners-2027.csv` with its trade, date and source (checked 2026-12-24). Trades after that date come from nflverse.
- **Compensatory picks** (rounds 3-7) are announced in March. Until then the app uses NFL.com's projection, team by team (`data/comp-picks-2027.csv`, checked 2026-12-24).
- **Needs**: for each position group, the team's current starters by 2026 snaps, their pay as a share of the cap, the pick spent on them, their age and whether their contract ends after 2026. A starter on injured reserve still counts. What each fact is worth is fitted on real drafts (computed); quarterbacks have their own study since 2006 (`pipeline/quarterbacks.py`).
- **Cap**: 2027 commitments from active contracts, estimated from contract averages. Real cap sheets differ.

### 3.11 The AI teams on draft day
Each pick weighs, picked by Claude:
- **Board value**: the consensus of the four public boards (average rank, weighted to the ones that are made of many boards; a player missing from a board counts as 30 past its end), 80% consensus and 20% model for board players, the model alone (discounted) for the rest. Each team's grades then spread players apart more than the flat value chart (power 1.6) and add their own noise (each team's board differs, as real boards do).
- **Position value**: how early each position goes in real drafts 2000-2026 compared with board rank (computed). A QB or edge rusher gets a premium, a running back or safety a discount.
- **Need**: bigger at the top of a team's needs, fading in later rounds.
- **Team habits**: each team's own position habits and trade rate from its last five drafts, blended with the league average (computed). Picked by Claude: team habits, not GM habits, because GM changes aren't in the data.
- **Reaches**: a small chance per pick of taking a player rated lower, more common in later rounds.
- **Trades**: a team trades up when a player it rates far above what it expects at its own pick is about to go, pays the value chart plus 5%, and takes that player. The team on the clock only moves down when its top two are close. A QB-needy team is more eager. Tuned to about 6 trades at first-round picks and 17 in rounds 1-3 per draft; real April trades 2018-2025 averaged 6.1 and 20 (computed from nflverse trades).
- **Runs**: when two players at one position go close together, teams that need that position move it up a little (a real draft-room effect, estimated size).

### 3.12 Your board and the app
A web page, opened from the repo (`npm start` serves it locally; no internet needed except player photos). Your board, notes and grades are saved in the browser and can be exported to a JSON file and imported again.

## 4. Claude's picks (confirm later)

1. Separate project, no AFM code or data. **Picked by Raichel.**
2. Tech: Python scripts build the data; a plain web page (no framework) runs the board and the mock draft in the browser; tests in Python and Node. Simple to open and debug.
3. Eligibility rule in 3.1.
4. Pool size (about 700) and the position quotas in 3.1.
5. Trait list per position and the stat behind each trait estimate.
6. No auto-filled character or injury notes; hand entry with links only.
7. Hit outcome definitions in 3.8.
8. Our own value chart from career value, with Jimmy Johnson alongside.
9. Team habits instead of GM habits.
10. The consensus: average rank of the three boards, the newest board counted double. Since 2026-12-24 the consensus of 26 boards counts three times.
11. AI pick weights and noise sizes (in `app/js/draft.js`, all in one place, labelled estimated): position values (QB 1.18 if needed, EDGE 1.08, OT 1.06 ... RB 0.9), need weight 0.3 in round 1 rising to 0.5, reach chance 4% in round 1 rising to 18%, grade spread 1.6, board noise 0.2.
12. Compensatory picks as NFL.com projects them, until the league awards the real ones in March.
13. Draft order uses the average projected slot; the mock doesn't yet redraw the order per simulation.
14. Class grades and steals/reaches use each player's rank among the players who entered that mock. The grade also counts how the league saw the player in that draft, the team's needs, and what it won or lost in trades (2026-12-25).
15. Needs weights: 65% pay percentile at the position, 35% draft pedigree, minus age past a decline age per position, minus 0.25 for a contract ending after 2026; kicker and punter needs halved.

## 5. The realism pass (planned next)
Things real draft rooms have that tonight's build leaves for later:
- All-star games (Senior Bowl, East-West Shrine) with weigh-ins and practice notes.
- Top-30 visits and private workouts as events that hint at interest.
- Medicals and re-checks; a failed physical with one team only.
- Smoke screens: fake interest in mocks.
- Scouts and coaches disagreeing on one player.
- Rookie contract value and the fifth-year option in the value chart.
- Late news (an injury at a pro day, an arrest) entered by hand.
- Position projection: a college edge who projects to linebacker, a tackle who moves inside.
- Scheme fit from each team's real play-by-play (personnel, coverage shells).
- After the draft: class grades, then results tracking each year against the experts.

## 6. Known gaps
- No tackles, pressures, snaps or grades in the free data, so linemen and linebackers rely on the boards and size.
- No birth dates for college players.
- The three boards were copied by a summariser; spot-check them.
- Draft order is a projection until January.
- Compensatory picks are a projection until March.

## PFF (2026-12-24)
The player tracker (`docs/tracker.md`) and the draft model rebuilt on the owner's PFF files (`docs/pff-model.md`). Both run on the owner's Mac, in the Player Tracker app (`docs/player-tracker-app.md`); the data never enters this repo.

Raichel agreed to this order on 2026-12-24:
1. Side by side for up to four players. Done.
2. Fewer quarterbacks in the mock draft. Done: about 14 a draft, was 18 (real since 2015: 11.4, at most 15).
3. Conference filter and export in the tracker. Done.
4. Fresh public boards in January, once players have declared. Then also take out who stayed in school. The second half was done early: by 2026-12-25, 83 declared and 141 stay, 20 of them ranked on the public boards. With the players who accepted an all-star game, 211 are in. The rest is planned for 22 January 2027, with a second look on 31 January for players in the championship game. Steps:
   - Copy each new board to `data/boards/` (one CSV per board and date), list it in `BOARDS` in `pipeline/build_app.py`, then run `fetch.py --fresh` and `run_all.py`. Keep the older files: the app sets each board against its own older list and shows who rose and who fell.
   - Bring `data/decisions-2027.csv` up to date (name, school, in or out, date, source). After the deadline, who is on neither list stays in school unless his seasons are up.
   - Publish a new version (`docs/player-tracker-app.md`, "Publishing a version"). The app gets it by itself and scores the class again the first time it opens.

Raichel said the draft AI feels off (2026-12-24) and picked "Fix all four": newer boards, real quarterbacks, starters who count when hurt, planning over two picks. What was wrong, what changed and the numbers: `docs/ai-design.md`, "What felt off". The mock draft also exports to Excel with what every team weighed.

Picked by Claude in that work, confirm later:
- The consensus of 26 boards counts three times, CBS Sports and Pro Football Network once each.
- Need words on the screens: High from 1.3 times an average team, Medium from 0.9.
- A team weighs its next pick when that is at most 24 picks away, and as much as the one on the clock.
- How often round 1 deals get done, by pick (`TUNING.trades.dealTop`).
- Veterans for sale: players in the last year of their contract, at every position the team on the clock needs, for about the price of its pick.

The night of 2026-12-25 (Raichel asked for constant improvements and new features while asleep). All of it was picked by Claude, confirm later:
- **Tracker**: whole careers, single games and latest games; one season up close, next to the players who were drafted, with players like him; past drafts and combine results; the Experience filter with transfers; strong opponents apart; every season against the one before; two stats against each other as a chart; percentiles in color for a whole position, also from the Big Board; a page for every team's season; saved searches; notes on any player. What each does: `docs/tracker.md`.
- **2027 class**: who rose and who fell on the boards since October; how deep each position is next to the last ten drafts; Games to watch with who sits out his bowl; all-star invitations and reasons for missed games; paste any ranking into My Board; Excel files of My Board, the Big Board and the simulations.
- **Mock draft**: drafts are saved while they run; go back to one of your picks and choose someone else; class grades that count needs and trades; veteran prices by how good he is. The numbers: `docs/ai-design.md`.
- **Simulations**: a team's page says who is still there at each of its picks, by board rank or by your own board (`app/js/still-there.js`). Eight expert mock drafts stand next to our own numbers: on a player's page, on a team's page, and on Simulations as "Where the experts disagree" (`app/js/mocks.js`, `docs/data.md`).
- **Your own calls** (`app/js/calls.js`): say on a player's page that he enters the draft or stays in school and where the league has him (such as No. 75, when the boards are behind the news), and on a team's page how much it needs a position (High, Medium, Low). A place takes the place of the public boards for the draft AI, and the draft model says nothing about him then. Mock drafts, simulations, pages and Excel files follow it. A word on a need stands for the need of a real team: of the teams that need the position that much, the one in the middle. A report on a player from after your call counts more than the call.
- **Why they took him** (`app/js/ui/why-sheet.js`, the numbers from `app/js/ai/why.js`): "Why" at every pick, in the draft room and on the recap, opens the team's first five choices at that pick with the chance of each, and what spoke for the player taken next to anyone else on the list, part by part. The parts drawn at random stand apart. At one of your picks it shows whom the AI would have taken for you.
- **Trade calculator** (`app/js/trade-calc.js`, `app/js/views/trade.js`, links on Teams, on each team's page and under More): choose two teams and their picks of 2027 and 2028. It says who moves up and what he gives for each point he gets, on the chart fitted to the real swaps since 2011. Fair is the range in which eight of ten real teams stayed (0.91 to 1.14); 353 of the 458 real swaps without a player fall in it, 68 of the 97 since 2024; most of the others paid more. Next to it stand the Jimmy Johnson chart and the career value of each pick. If it is not fair, it names up to three ways to fix it (one to four picks more), and it lists the five real swaps most like it out of 538 (`app/data/past-trades.json`, `pipeline/trade_history.py`).
- **What's new**: a card on the first screen and a list with a link to each new thing (`#news`, `app/js/news.js`).
- Not done, a question for Raichel: PFF tables that are not read yet (play action, screens, slot, run direction, who covered whom).

Raichel tried the app on 2026-12-25 and is "pretty happy with the trading aspect". Two things came out of it, both done the same day: a team with three first-round picks hardly buys or asks for a fourth, and every offer can be countered, back and forth. How both work and the numbers: `docs/ai-design.md`. Picked by Claude there, confirm later:
- The screen for a counter is the trade builder with their offer filled in. Their picks stand first in the lists, and what they have on the table stays in view with Accept and No thanks.
- If you close it without an answer while that team is on the clock, it waits another 5 seconds (2.5 on Fast), then picks.
- A team that called gives up half of the room to its limit each time it counters. After three lowballs it hangs up for the round.

The same day Raichel sent a draft where round 1 felt off: safeties too late, the Jets with three other players before a quarterback, a top guard behind two tight ends, a second quarterback for Las Vegas. Most of it came from one mistake: four players were in the past drafts twice, among them the third pick of 2020, so the AI had learned that a player's place on the boards says little. Fixed, and the AI learned again (version 1.2). The numbers: `docs/ai-design.md`, "The second round". Picked by Claude there, confirm later:
- The luck of the day counts a third less in round 1, so round 1 is a bit tamer than real ones.
- Safeties get 1.4 times the odds in round 1 and tight ends 0.74 times, on top of what the AI learned. That puts safeties between the last six drafts (hardly any in round 1) and the twelve since 2015.
- A team hardly takes the same position twice in round 1 (3 of 103 teams have since 2000).

Also that day Raichel asked for the app as a download on GitHub, and that it brings itself up to date at every start (version 1.3). How that works, and what Claude picked: `docs/player-tracker-app.md`, "A new version".

## Build status (2026-10-15)

Built tonight and merged to `main`:
- The data pipeline (`pipeline/`), the draft model with its test report, hit rates and the value chart.
- Teams: projected order, 2027 picks after trades, needs, estimated cap, draft habits.
- The web app: big board, player pages, my board, teams, mock draft with trades and the UDFA rush, simulations, model and data page.
- Tests for the engine and the data.

Not built yet (next, in this order unless Raichel changes it):
1. Raichel's calls on the picks in section 4.
2. Redraw the draft order in each simulation, and future-year picks in trades.
3. Scheme fit from each team's play-by-play.
4. The realism pass in section 5.
5. After the draft: class grades against real careers, results tracking, your scouting accuracy.
