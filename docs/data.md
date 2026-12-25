# Data: sources, joins and gaps

Every figure in the app is labelled as **published** (with its source), **computed** (from the data below) or **estimated** (a guess to check).

## Sources

| File in `raw/` | Source | Used for |
|---|---|---|
| `player_stats_{2014-2026}.csv` | cfbfastR-data (`sportsdataverse/cfbfastR-data`, play-level player stats) | College stats per player season |
| `cfb_rosters_{2013-2026}.csv` | cfbfastR-data | Names, schools, position, class, height, weight, hometown, photo link |
| `cfb_schedules_{2014-2026}.csv` | cfbfastR-data | Opponent Elo, division (FBS/FCS), conference. A player's conference and level come from his school here, never from his stats: linemen have none (fixed 2026-12-24) |
| `draft_picks.csv` | nflverse | Past drafts and careers (seasons started, Pro Bowls, career value AV). Also the tracker's past drafts (`pipeline/draft_history.py`) |
| `combine.csv` | nflverse | Size and test percentiles by position. Everybody's results since 2000 for the tracker (`pipeline/combine.py`, `app/data/combine.json`) |
| `players.csv` | nflverse | PFF ids of drafted players, to train the PFF draft model. Birth dates, sizes and ESPN ids for the tracker's player pages |
| `contracts.parquet` | nflverse (from OverTheCap) | Pay, contract end years, cap commitments |
| `roster_2026.csv`, `snaps_2026.csv` | nflverse | NFL starters, ages, snap shares, who is on injured reserve |
| `hist/` | nflverse | Rosters and season stats since 2003, snaps since 2012. For the needs of past drafts and the quarterback study |
| `games.csv`, `trades.csv` | nflverse `nfldata` | 2026 results and schedule, pick trades. The app also fetches `games.csv` live for the standings; the 2025-2026 games are built into `teams.json` (`games`) as its fallback |
| `data/boards/*.csv` (in git) | [Consensus of 170 boards, BigBoard.cc](https://bigboard.cc) (2026-12-23, 767 names, weight 5), [Consensus of 26 boards](https://sticktothemodel.com/draft/prospect-overview/big-board) (2026-12-22, weight 3), [CBS Sports Mike Renner](https://www.cbssports.com/nfl/draft/news/mike-renner-2027-nfl-draft-big-board-top-200-prospects-bowl-season/) (2026-12-09), [Pro Football Network](https://www.profootballnetwork.com/nfl-draft-hq/big-board) (2026-12-14) | The consensus. The longest one ranks about three times as many players as get drafted, so hardly anybody who gets drafted is on no board. Older lists of a source show who rose and who fell (below); the PFF list from April is kept, unused |
| `data/qb-need.json` (in git) | nflverse games, rosters, season stats, picks and contracts 2003-2026 | When teams take a quarterback, learned from the drafts since 2006 (`pipeline/quarterbacks.py`, computed) |
| `art/nfl_teams_colors_logos.csv`, `art/cfb_teams_colors_logos.csv` | nflverse (`nflverse-pbp`), cfbfastR-data (`teams/`) | Team names, colours and logos (`pipeline/art.py`, see "Team art") |

Who rose and who fell: `pipeline/board_moves.py` sets the newest list of each source against its own list of at least four weeks before and writes `app/data/board_moves.json`. Now that is CBS Sports (October 14 and December 9, 2026) and NFL Draft Buzz (October 15 and [December 24](https://www.nfldraftbuzz.com/buzzbigboard/1/2027), 100 names each), which is not in the consensus. A new file in `data/boards/` joins in by itself. The ranks are published. Computed in `app/js/moves.js`: how often a rank halved, on average over the sources by their weight, so 100 to 50 counts as much as 10 to 5; a list that leaves him out counts as the place after its last one. The two sources agree a little (correlation of the moves 0.31 over 66 players on all four lists), so one board alone says little. Players who stay in school leave the lists, which lifts everybody behind them a bit: in January that matters more than it does now.

How deep each position is, next to the last ten drafts (Claude's idea, 2026-12-25, on the Big Board): `pipeline/class_depth.py` counts the positions among the first 32, 64 and 100 picks of 2017 to 2026 and writes `app/data/class_depth.json`. `app/js/depth.js` counts this class in the order of the consensus, and someone who may stay in college by his chance to enter (computed).
- A pick counts at the position he had before his draft: on the last public board (`data/history_boards`), else at the combine, else in the list of picks. Where those only say OL, DL, DB or OLB, his NFL position decides, then his size. nflverse's list of players agrees on 880 of 961 picks. Most of the others were tackles in college and play guard in the NFL. Travis Hunter counts as a cornerback, as on the last board of 2025.
- Boards are off by themselves. The last ones before six drafts missed the real number at a position by 0.8 players in the first 32, 0.9 in the first 64 and 1.4 in the first 100 (computed). Four boards from October to December missed by 0.9, 1.2 and 1.8, without who stayed in school (`MISS`): [Sports Talk](https://sportstalk.substack.com/p/nfl-draft-2025-october-top-250-big) (October 31, 2024), A to Z Sports ([December 25, 2024](https://atozsports.com/nfl-draft/2025-nfl-draft-top-100-big-board-consensus-rankings-college-football-playoff-quarterfinals-abdul-carter-travis-hunter-shedeur-sanders-cam-ward/) and [October 30, 2025](https://atozsports.com/?p=304616)) and [CBS Sports](https://www.cbssports.com/nfl/draft/news/2026-nfl-draft-top-prospects-big-board-rankings) (November 5, 2025). For the last weeks before the draft use the first three numbers.
- An arrow marks a number further from the average than that. On those four boards 43 of 54 such numbers were on the same side in the draft, at about half the distance. That is only two drafts, so it is an estimate.

Three older public boards (October 2024, October and November 2025) taught the app how often a player at each place is drafted. Only the numbers fitted on them are here, in `TAKEN` and `MIDDLE` in `tracker/draft_model.py`; the links are in `docs/pff-model.md`.

The public boards were copied from the public pages by a summariser on 2026-10-15. Spot-check them. The CBS list had Carter Smith twice (99 and 108); the second was dropped. "Cade Uluavu" was a copying mistake for Cade Uluave (corrected 2026-12-24).

`data/research/allstar.csv` (in git) also holds who accepted an invitation to the Senior Bowl or the Shrine Bowl of 2027 (see `data/research/allstar.md`). Those games are for players who enter the draft, so they count as declared unless the file below says otherwise.

`data/missed-games-2026.csv` (in git) says why a player missed games in 2026: name, school, note, source, link, date. Published, copied by hand on 2026-12-25 from ESPN's prospect rankings and the injury reports before the bowl games. The note shows on his page and in his flags. It carries no weight in the model.

`data/bowl-out-2026.csv` (in git) says who sits out his bowl game (`out`) or may (`maybe`): name, school, status, note, source, link, date. Published, copied by hand on 2026-12-25 from [Covers](https://www.covers.com/ncaaf/bowl-game-opt-out-tracker), [KoogaProps](https://www.koogaprops.com/college-football/bowl-opt-outs), [Sportsbook Review](https://www.sportsbookreview.com/picks/college-football/opt-out-tracker-injuries-transfers-coaching-changes-bowl-games-2026-27/) and [Blue Chip Analytics](https://bluechipanalytics.com/college-football/opt-outs/), only for players of the 2027 class. `out` needs a report that he opted out, is out for the season or is hurt; a player only listed as questionable is `maybe`. `pipeline/college_games.py` puts it in `college_games.json` for the Games to watch screen, with the games still to come from cfbfastR's schedule, which the app fetches again by itself, and the dates of the Senior Bowl ([Mobile Sports Authority](https://www.mobilesportsauthority.com/2027-panini-senior-bowl)) and the Shrine Bowl ([Pitt Athletics](https://pittsburghpanthers.com/news/2026/12/16/football-kent-accepts-invitation-to-east-west-shrine-bowl)). In the file, `later` holds the playoff games whose teams are not known yet (published, copied by hand from the [NCAA](https://www.ncaa.com/news/football/article/2026-12-06/2026-27-college-football-playoff-schedule-dates-tv-channel-sites) and [FBSchedules](https://fbschedules.com/college-football-playoff-sets-2026-27-schedule-kickoff-times-tv-designations/)), and `rows` how many games the schedule had, so one that comes in half never replaces a whole one.

`data/decisions-2027.csv` (in git) holds who enters the 2027 draft and who plays on in college: name, school, `in` or `out`, date, source. Published, collected by hand on 2026-12-24 from the trackers of [Draftanomics](https://draftanomics.com/declarations), [Pro Football Network](https://www.profootballnetwork.com/nfl-draft-hq/draft-declarations), [Deepfield](https://deepfieldsports.com/declarations) and [We-Draft](https://we-draft.com/events/declarations/2027), each line with the outlet or person that reported it. Only firm statements count: CJ Carr, Arch Manning, Darian Mensah, Sam Leavitt and Matayo Uiagalelei were still open that day. `pipeline/decisions.py` links them to the rosters by name and school.

## How things are joined

- **Stats to players**: the play rows carry the offense's team, so defensive stats sat under the opponent. Every player-game is moved to the player's roster team for that season.
- **Past drafts to college players**: last roster season S, drafted in S+1, by normalised name and school, then by name alone when it is unique that year. Matched share of real picks: 82-85% for 2017-18, 90-99% from 2019. Before 2017 the rosters are too thin, so the model trains on 2017-2026.
- **Board players to roster players**: by normalised name, then school. Two nicknames are mapped by hand (`NAME_ALIASES` in `pipeline/build_app.py`). A player who declared or stands on a board but is on no 2026 roster (he sat out, or the list misses him) comes from his 2025 roster (`off_roster` in `pipeline/players.py`): ten players, for example Brendan Sorsby, Ezra Christensen and Jabari Mack. All board players are found now.
- **Positions**: the boards' position wins. Otherwise the roster position, with vague ones split by size (OL: 6'5" and up is a tackle; DL: 285 lb and up is an interior lineman unless he has a sack every three games, and 280 lb and up is one in the app when no board lists him, which is right for 26 of the 27 who are on a board; DB: 200 lb and up is a safety). Estimated cut-offs.
- **Pick ownership**: `data/pick-owners-2027.csv` (in git) lists every 2027 and 2028 pick that is not with its own team, with the trade, its date and the source. Published, checked 2026-12-24; all other picks are at home. Trades after that date come from nflverse's list.

## Team art (logos and colours)

Built by `pipeline/art.py` into `app/data/art.json` and `app/img/nfl/<ABBR>.webp`. All of it is **published** data; `art.json` carries a `source` line with the fetch dates.

- **NFL names, nicknames and colours** (`c1`, `c2`): nflverse `teams_colors_logos.csv` (`nflverse/nflverse-pbp` on GitHub), fetched 2026-10-17. All 32 teams.
- **NFL logos**: 32 files bundled with the app, transparent, 256 x 256, 6-26 KB each (375 KB in all). The pipeline takes each team's ESPN logo (500 px, the link in the nflverse table), then its Wikipedia logo. The build machine on 2026-10-17 could reach neither (ESPN, Wikipedia and the NFL's sites are blocked there; only GitHub and the package registries work). So these files were made once from vector logos and checked by eye against nflverse's square logo tiles (which come from ESPN):
  - 30 teams: the SVG logos in the npm package `nfl-team-logos` 1.5.0 (2025-07-05).
  - Bears: that package has the bear-head alternate, so the "C" comes from the npm package `react-native-nfl-logos` 1.0.0 (SVG).
  - Titans: `titans.png` in `nflverse/nflverse-pbp` (the current logo).
  - Each team's `logo_src` in `art.json` names its file's source. When `art.py` runs on a machine that reaches ESPN, it replaces the files with ESPN's logos and says so in `logo_src`. When nothing is reachable it keeps the bundled files. Last resort for a missing file: nflverse's square tile (opaque).
- **Past-draft team codes**: the comps use Pro Football Reference codes (`GNB`, `KAN`, `OAK`...). `art.json` `nfl_alias` maps them to the app's codes (`OAK` -> `LV`).
- **College colours**: cfbfastR-data `teams/teams_colors_logos.csv` (College Football Data team info, updated 2026-10-12). These are the data feed's colours, which can differ a little from a school's own brand guide. Never filled in by hand.
- **College ESPN ids**: the cfbfastR schedules (`home_id`/`away_id` are ESPN team ids), matched by the exact school name; the colour table is then read by id, which also covers its other spellings ("Appalachian State" for App State, "UMass" for Massachusetts, "Dixie State" for Utah Tech...). **College logos** are ESPN links built from the id (`https://a.espncdn.com/i/teamlogos/ncaa/500/<id>.png`). The app loads them when it runs; the Mac app saves them after the first load.
- **Coverage** (2026-10-17): 184 schools are named in `prospects.json` (schools, former teams and comps' schools). All 184 have an ESPN id and a logo link; 183 have colours. All 59 schools of the top-100 consensus prospects have colours. `tests/test_data.py` checks this.
- **Gaps**: UT Rio Grande Valley is not in the colour table (id and logo only). 12 schools have no second colour (East Texas A&M, Hampton, Houston Christian, Lindenwood, Louisiana, Massachusetts, McNeese, Monmouth, New Haven, South Alabama, Utah Tech, West Georgia). In some pairs the second colour is the same or nearly the same as the first (Florida, Missouri, Minnesota, Ole Miss, Penn State and 15 more); the app's colour helper (`lightPair` in `app/js/ui/art.js`) lifts very dark colours so a screen never goes dark. College logos can't be checked from the build machine (ESPN is blocked there).
- Refresh: `python3 pipeline/art.py --fresh` downloads the tables (and tries the logos) again; `run_all.py` runs `art.py` after `build_app.py`.

## Known gaps

- No tackles, pressures, snaps or grades in the free college data. Offensive linemen have no stats at all.
- "Games" counts games with a recorded stat, so it undercounts defenders and can't tell injury from depth.
- ESPN's class year was broken before 2017 in the rosters, so class is also estimated from seasons on a roster.
- College birth dates aren't in the data, so age can't be used.
- The veterans in nflverse's trade list end in April 2026. For the picks, `data/pick-owners-2027.csv` has everything up to 24 December 2026.
- Compensatory picks are announced in March 2027. Until then `data/comp-picks-2027.csv` has NFL.com's projection.
- Cap space uses contract averages and an estimated $305M 2027 cap.
- Some board players may have been hurt or changed position since the board was written.
- The College Football Data API itself, ESPN and Pro Football Reference were blocked by the build machine's network. The data came through the GitHub mirrors above.
