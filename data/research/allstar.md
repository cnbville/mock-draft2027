# All-star game participants (Senior Bowl, East-West Shrine Bowl), 2016-2026 drafts

Built 2026-10-16.

## Files
- `allstar.csv`: 2,596 rows. Columns: draft_year, game (senior_bowl | shrine), player, school, position, notes, source.
  draft_year is the year of the draft. The game was played that January or February.
- `raw/sbYYYY.txt`, `raw/shYYYY.txt`: the lists as copied (player|school|position[|source]).
- `build_allstar.py`: turns `raw/` into `allstar.csv` (`python3 build_allstar.py raw allstar.csv`).
- No `captains.csv` (see below).

## Sources and coverage
| Game | Years | Source | Rows per year |
|---|---|---|---|
| Senior Bowl | 2016-2026 | Wikipedia "<year> Senior Bowl" roster tables | 108-143 (complete) |
| Shrine | 2016, 2017, 2018 | NFL.com "East-West Shrine Game rosters" articles | 107-123 (complete) |
| Shrine | 2019 | vikings.com roster article | 113 (near complete) |
| Shrine | 2020 | Wikipedia notable players + footballgameplan.com + NFL.com + hustlebelt.com | 53 (partial, about 40%) |
| Shrine | 2021 | fantasypros.com invite list | 48 (partial; game canceled for COVID, invites only, skill positions only) |
| Shrine | 2022 | profootballnetwork.com accepted-invite tracker | 118 (running list, not the final roster) |
| Shrine | 2023 | yahoo.com roster article (+ Taron Vincent from commanders.com) | 142 |
| Shrine | 2024, 2025, 2026 | team-site roster articles (giants.com, buccaneers.com) | 126-137 |

The source URL is on every row. All rows are checked against a web source. None come from memory. One note on Shedeur Sanders (2025 Shrine) is from memory and marked as unchecked.

## Notes column
- `game roster` / `announced roster`: on the published roster. A few late withdrawals or replacements may be missing.
- `invited...`, `accepted invite (running list...)`, `partial...`: see the table above.
- 42 Shrine rows have the flag "also on Senior Bowl roster same year". This means the player moved up to the Senior Bowl, or played both games (in 2016-2019 the Shrine game was played the week before the Senior Bowl). Match was on name and school.

## Known gaps
- **2027 invites** (copied 2026-12-25): 96 players who accepted for the Senior Bowl and 52 names for the East-West Shrine Bowl, from the trackers of All Access Football ([Senior Bowl](https://www.allaccessfootball.com/p/panini-senior-bowl-2027-invite-tracker), [Shrine Bowl](https://www.allaccessfootball.com/p/shriners-childrens-east-west-bowl)). Compared with the [Senior Bowl's own page](https://www.seniorbowl.com/accepted-invites/) the same day: four names were only there and are added, and two that are not on it now say "invited". The note says "accepted invite" or only "invited". Who accepted counts as entering the draft (`pipeline/decisions.py`) and carries the game on his page; who is on both lists counts for the Senior Bowl. Both lists still grow in January: copy them again then.
- **What an invitation says** (computed from the rosters since 2016 and the drafts): 74% of the Senior Bowl players and 33% of the Shrine Bowl players were drafted. For a player who already stands on an April board it adds nothing (0.11 ± 0.18 in log-odds). For one on no board it does: 18% of 159 were drafted, against 2.3% of the others. That is the only place where the model uses it.
- Shrine 2020 and 2021 are partial. 2022 is a running invite list, not the final roster.
- Positions are as each source gave them (mixed: DL/DT/IDL, OL/IOL/G, EDGE/DE/OLB). Normalize them before use.
- School names were lightly standardized (Miami (FL), NC State, UConn, UCF, FIU). Canadian schools are marked "(U Sports)". Small-school names are kept as given.
- Names are as published, with suffixes kept (Jr., II). Join to draft data on a normalized name plus school.
- Wikipedia roster tables may include a few players who withdrew before the game.

## Captains (captains.csv not built)
There is no systematic public source for final-season team captains of top-100 prospects. Captaincy is listed only on each school's roster pages or in news, and the format differs by school and year. Building the file would mean one lookup per player (about 700 for 2020-2026), so it was skipped. A cheaper stand-in: grep scouting-report text (for example, NFL.com prospect profiles) for "captain".

## Housekeeping
The working folder `research2/allstar_raw/` also holds files this task did not write (`senior_bowl_YYYY.txt`, `official/`). They look like another run's copies of the same rosters. They were left in place and are not used here.
