# The draft and trade AI

Built 2026-10-16 on branch `claude/project-thread-sz8qog` from the plan Raichel approved ("Yes, all of it").
Offer tuning (Raichel chose "Tune offers first") is on branch `claude/draft-ai-tuning-im3eho`, 2026-10-16.
Merged to main 2026-10-17 on Raichel's OK. It does not yet meet every backtest target (below).
Changed 2026-12-24 after Raichel said it feels off ("Fix all four"): see "What felt off". Fitted again on 2026-12-25 after a mistake in the past drafts came to light: see "The second round".

On a computer with the PFF files the weights are refitted on the PFF draft model, with their own backtest: `docs/pff-model.md`. The numbers below are the free version's.

## How a team picks
- `app/js/ai/model.js` scores every player for the team on the clock. The score combines:
  - Talent (log of public board rank) and position, by round, with extra round-1 terms.
  - Need facts per position: pay, pedigree, snaps, age, expiring deals, depth and recent picks. Quarterbacks have their own study (below).
  - Scheme fit and the draft lead's own history (positions, testing, age, size, Power 4 and Senior Bowl leanings).
  - Testing, level, all-star games, the model's gap to the board, board disagreement, a hot seat and a new GM.
  - Runs and scarcity at a position, and what the team already took in this draft.
  - Its next pick, when that comes soon (below).
- The weights are fitted on real drafts (`tools/fit_pick_model.mjs`, a conditional logit). Training uses 2020, 2023 and the first 64 picks of 2021, since the 2021 board stops at 130. Testing uses 2024-2026.
  - Held-out log-likelihood per pick: -4.133 with every feature, against -4.180 for board and position only (computed).
  - Six drafts are few for what a roster needs, so those weights start from all 17 drafts since 2010 (`pipeline/needs_model.py`, `docs/needs-model.md`) and move away from them only where the six say so.
- Each simulated draft adds three layers of noise: the league's view of a player, each team's own view, and the call on the day. In round 1 the day counts 0.7 times what the fit says (`TUNING.noise.day`), later in full: see "The second round".
- Public medical and character flags are in the data but carry no weight (estimated). The fit gave them the wrong sign: about 22 flagged players a year is too few, and the public board already prices most flags.

## What felt off
Raichel's examples on 2026-12-24: Arch Manning first overall, the Jets taking an edge rusher at 4 and their quarterback at 9, Seattle drafting a quarterback right after winning the Super Bowl with Sam Darnold, Will Heldt and Yhonzae Pierre behind three running backs. Raichel picked "Fix all four":

1. **Boards.** Three boards from December (`docs/data.md`) replace the ones from October and April.
2. **Quarterbacks.** `pipeline/quarterbacks.py` learns from all 672 team drafts since 2006 when a team takes one, where the pick model has six drafts with 25 of them. It knows the real starter, hurt or not (most of the team's starts over three seasons), how well he plays (EPA per play against the average quarterback), his age, his deal, whether he is the team's own first-rounder, and what the team drafted in the last two years. The pick model only decides how much that counts, and gives it a weight of 1.00 (1 = as it is).
3. **Starters.** Every position knows who starts when healthy: a player on injured reserve counts for the games he played, a healthy one who sits on the bench does not. Where a man lines up comes from Next Gen Stats and PFF (both in nflverse's `players.csv`), because the rosters call edge rushers and linebackers alike "OLB". Until 2026-12-25 about 34 of the 703 starters were the wrong man: Houston had no Will Anderson Jr., Denver no Nik Bonitto. With PFF files the starters' grades of the last three seasons count too (`tracker/nfl_level.py`).
4. **Planning.** A team with another pick at most 24 picks later weighs both: of two players it likes about the same, the one who won't last goes first (`waiting` in `app/js/ai/market.js`). Nobody waits for a quarterback. Of the 27 teams that took one with one of several first-round picks since 1994, none passed on him first and took him before pick 18.

How often teams took a quarterback in round 1, and what the study says for drafts it didn't see (computed):

| Team | Team drafts | Took one | Expected |
|---|---|---|---|
| Starter keeps the job, under 34, better than average | 245 | 2.0% | 1.8% |
| Same, not better than average | 202 | 12.4% | 11.4% |
| Starter 34 or older | 120 | 14.2% | 14.4% |
| Nobody's job for sure | 105 | 15.2% | 17.3% |
| Paid like the face of the team and not too old | 124 | 0% | 0.5% |
| Has a round 1 pick from the last two drafts | 126 | 1.6% | 1.8% |
| Its own round 1 pick of the last five drafts plays about average or better | 133 | 0.8% | 0.9% |

Paid like the face of the team: a second contract with 13% of the cap a year and three seasons to go, or 16% and two, or 20% and one (estimated). That covers Jalen Hurts (23% through 2028): Philadelphia took a quarterback in round 1 in 27% of 150 test drafts before, and in none now, while 8 expert mock drafts of December 2026 never had one there.

It counts until he is 34, and until 36 when he still plays well (`PAID_UNTIL`, estimated). Of the teams with such a man of 33 to 36, 4 of 18 took a quarterback in round 1 when he played no better than the average did, and none of 18 when he still played well (computed). Dallas has Dak Prescott, 34 in 2027 and well above average: it took a quarterback in round 1 in 22% of 200 test drafts, now in 1%.

The last line is new since 2026-12-25. Before, Washington, Houston, Denver and Carolina each took another quarterback in round 1 in 9 to 12% of the 2027 test drafts, next to Jayden Daniels, C.J. Stroud, Bo Nix and Bryce Young. Now it is 2 to 6%. A new first-rounder also counts for more the higher he went: none of the 61 teams with a top-five pick from the last two drafts took another. How far a team got in the playoffs adds nothing to that (tried).

Error (log loss) 0.204, against 0.312 with one chance for all. In test drafts of 2024 to 2026 the error per team went from 0.253 to 0.160.

Raichel's examples in 200 test drafts of 2027 (free version, computed):

| | Before | Now |
|---|---|---|
| Arch Manning, middle pick | 3 | 36 |
| Drew Mestemaker, middle pick | 7 | 1 |
| Jets take their quarterback with their first pick / later in round 1 | 31% / 40% | 93% / 2% |
| Seattle takes a quarterback in round 1 | 21% | 5% |
| Running backs before pick 28 | 1.3 | 0.9 |
| Will Heldt / Yhonzae Pierre, middle pick | 27 / 22 | 29 / 31 |

Heldt and Pierre go later than before because the December boards have them later (39th and 36th together). "Now" is the version of 2026-12-25.

Reading whole test drafts showed more that was off, all fixed the same day:
- **Pick 1 changed hands** in about half of the drafts. It never has since 2011. How often a deal gets done in round 1 now depends on the pick (`TUNING.trades.dealTop`).
- **Trades moved one to three spots.** Real ones go further, so teams don't call for next to nothing (`effort`) and value the right to choose more (`overconfidence`).
- **Moving down for nothing**: pick 249 for pick 239 and nothing on top, in 0.7 trades a draft. That is 2 of the 476 real trades without players since 2011. Who moves up now always adds something.
- **Two quarterbacks in round 1** went to one team in 28% of the 2027 drafts. None of the 91 teams that took one there since 1994 took another before round 4 (`QB_AGAIN` in `app/js/ai/model.js`).
- **One veteran** (tight end AJ Barner) was traded in 19% of the drafts. The team on the clock now picks among all positions it needs.
- **Passing on the quarterbacks at 4 and taking one at 10** happened to the Jets in 10% of the 2027 drafts, now in 1%. Since 2006, 15 teams passed on a quarterback with their first pick and picked again by No. 18. None took one there, where their need alone said 2.9. From 19 on a pass means nothing: 7 took one, their need said 5.1 (computed). So a team holds back until about pick 19 (`topPull` in `app/js/ai/model.js`, the size is estimated).
- **Teams spread their picks too evenly.** Of the teams with three picks in the first 100, 13% took a position twice in the drafts of 2017 to 2026 and 7% in test drafts. With their first six picks it was 62% and 50%. Now 11 to 13% and 60 to 62% (`TUNING.again`).
- **The same position in round 1 again.** Tennessee took an edge rusher in round 1 in 55% of the 2027 drafts and the Chargers in 50%, although both took one there in 2026. In the drafts of 2017 to 2026 a team spent 5.6% of its round 1 picks where its own round 1 pick of the year before went and 4.9% where the one of two years before went (11.8% and 10.8% by chance, without quarterbacks). From three years on it makes no difference. The needs study now knows it (`recent1`): test drafts went from 16% to 10% and from 9% to 4%. Tennessee is at 38% and the Chargers at 29% now, because both starters of both teams are out of contract and two of the best four prospects are edge rushers.
- **Down and right back up**: a team sold pick 52 and bought pick 53. Within ten picks that happened 3.2 times a draft, now 0.7, as in the 359 real trades of 2016 to 2026 (`TUNING.trades.buyBack`).
- **Rivals trading with each other**: 9% of the trades were inside a division, 5% of the real ones are. Now 5% (`TUNING.trades.division`).
- **A fourth first-round pick** (Raichel's example of 2026-12-25: the Jets, with 4, 10 and 11, called Detroit and offered 42 and 74 for 28). The AI weighed the player and the price, never how many picks a team already had in round 1. On the draft days of 2002 to 2026, 34 teams that picked next in round 2 or later bought a pick in round 1 (computed):

  | Picks in round 1 that morning | Teams | Came back into round 1 | Test drafts of 2020 to 2026 (200 each) |
  |---|---|---|---|
  | none | 77 | 1.3% | 3.9% |
  | one | 651 | 4.3% | 4.9% |
  | two | 70 | 7.1% | 8.8% |
  | three | 2 | none | 15.5% before, 6.5% now (one team, the 2020 Dolphins) |

  Since 1980, 14 teams had three or more, and none bought another on draft day (the 2000 Jets had their four the day before, [ESPN](https://africa.espn.com/nfl/story/_/id/29020239/how-jets-made-nfl-draft-history-2000-trades-chicken-wings)). So from three on a team is less eager (`TUNING.trades.moreFirsts`). In 800 test drafts of 2027 the Jets buy a fourth in 2% (before 10%) and call Detroit at 28 in 1% (before 4%). Being bad doesn't make a team shy: 24 of the 34 had won 37.5% of their games or less the year before. So the record counts for nothing here.
- **A quarterback at 2 or 3 for a team that has one**: Tennessee took one over Cam Ward in 11% of 296 test drafts, the Chargers one over Justin Herbert in 7%, because the pull of the very top was the same for everybody. Of the 56 teams since 2006 whose first pick was one of the first ten and whose quarterback cut the odds to about a third or less, none took another in round 1 (computed). Now the pull is as strong as the team's need, in full from an average team on (`looking` in `app/js/ai/model.js`): 0.7% and none, with as many quarterbacks in round 1 as before (4.2).
- **Picks from far down the team's own list**: the noise on the day alone lifted somebody whose odds were under a fiftieth of the first choice's, 1.3 times a draft in round 1. Minnesota took Gunner Stockton (No. 155 of the class) at 26 with Trinidad Chambliss still there, the 35th on its own list. Now such a player isn't in the talk in rounds 1 to 3 (`TUNING.dayReach`, estimated). Players from behind No. 64 still go in round 1, 0.5 a draft, but because the league or the team sees more in them.
- **Moving up for the second choice**: in 14% of the moves up (278 of 1,936 in 60 test drafts, 37% in round 5) the team took somebody who was not first on its own list, because the trade only looked at the players the whole league likes. Now a team moves up only for the first player on its whole list. The rates were set again: 150 test drafts of 2027 have 33.9 trades each, real 34.0, and round by round 5.4, 6.9, 5.6, 6.1, 5.6, 3.2 and 1.1 (with the 1.8 for a veteran).
- **Too many moves up in rounds 4 and 5**: 14 a draft, real 10.6. Now 10.6. Round by round the test drafts now have as many trades as the drafts of 2016 to 2026 (`TUNING.trades.dealRate`).
- **Round 6 began too suddenly**: 45% of picks 181 to 200 went to players beyond the first 300, 3% of picks 161 to 180. Real 22% and 8%, now 24% and 9% (`DEEP` in `app/js/ai/model.js`).

Round 1 trades per draft, by the pick that moved (computed; real: the 84 without players, 2011 to 2026):

| Pick | 1 | 2-5 | 6-10 | 11-20 | 21-32 | All |
|---|---|---|---|---|---|---|
| Real | 0 | 0.4 | 1.0 | 1.1 | 2.7 | 5.3 |
| Test drafts 2024-2026 | 0.01 | 0.4 | 1.1 | 1.1 | 2.8 | 5.4 |

How far teams moved, real / test: 1 spot 13 / 8%, 2-3 23 / 22%, 4-6 27 / 33%, 7-10 21 / 22%, 11-15 6 / 11%, 16 or more 10 / 4%.

The screens show the AI's own needs since then: how likely the roster makes a team to take the position in rounds 1 and 2, against an average team.

Against four public mocks from December ([SI](https://www.si.com/nfl/2027-nfl-mock-draft-four-quarterbacks-selected-first-11-picks), [A to Z Sports](https://atozsports.com/nfl-draft/2027-nfl-mock-draft-week-14-first-round-dolphins-jets-quarterbacks/), [ESPN](https://abc7news.com/post/2027-nfl-mock-draft-yates-predicts-32-first-round-picks-qb-landing-spots/20168219/), [ClutchPoints](https://clutchpoints.com/nfl/nfl-stories/2027-nfl-mock-draft-ahead-week-16-2026)): they have 4 or 5 quarterbacks in round 1, the AI 4.3. All have one for Miami and the Jets, as the AI mostly does (82% and 92%). The AI has Minnesota (52%) higher than they do, and Arizona (22%) lower.

Picked by Claude, confirm later: the 24 picks and the full weight in planning, how much each season counts for a quarterback, how long a team holds back after passing on one, the round 1 trade settings.

### The second round (2026-12-25)
Raichel exported a draft (seed 4394, playing Detroit) and wrote: safeties go too late. The Jets took a corner, a tackle and a running back before a quarterback, then moved up to 27 for Arch Manning. A guard from the first 20 fell behind two tight ends. Las Vegas took a quarterback a year after Fernando Mendoza went first overall. Teams may keep some freedom, but not that much.

**Most of it came from one mistake.** Two sources spell some names differently, so four players were in the past drafts twice: Jeff Okudah (2020, third on the board and the third pick), Cam Brown (2020), Joe Tryon-Shoyinka (2021, 48th and pick 32) and Nick Singleton (2026). Their copies stood on the board and nobody ever took them. From that the AI learned that a player's place says little, and that corners are cheap. Now `same_person` in `pipeline/draft_inputs.py` puts two spellings together, and `maybe_twice` reports everybody who looks like a second copy. How much less likely a player twice as far down the board is, by round (free version, computed):

| | Round 1 | Round 2 | Rounds 3-4 | Rounds 5-7 |
|---|---|---|---|---|
| With the mistake | 3.3 times | 2.1 | 1.4 | 1.2 |
| Now | 4.9 times | 3.3 | 2.6 | 2.3 |

Raichel's examples in 400 test drafts of 2027 (computed; Raichel's own app is the version with the PFF files):

| | Free, version 1.1 | Free, now | With PFF, 1.1 | With PFF, now |
|---|---|---|---|---|
| The Jets' first pick is a quarterback | 94% | 98% | 95% | 95% |
| The Jets have none after round 1 | 4.8% | 1.0% | 3.5% | 3.3% |
| A guard or center from the first 20 is still there at 28, a draft | 0.41 | 0.18 | 0.29 | 0.21 |
| The same after two tight ends ranked behind him went | 0.21 | 0.06 | 0.18 | 0.10 |
| A running back in the first 12 | 31% | 25% | 18% | 14% |
| Safeties in round 1, a draft | 0.7 | 0.8 | 1.0 | 1.2 |
| Players from the first 20 still there at 29, a draft | 1.5 | 0.9 | 1.0 | 0.8 |
| Picks 25 or more places ahead of the board in round 1, a draft | 1.3 | 0.8 | 1.0 | 0.8 |
| Las Vegas takes a quarterback in round 1 | never | never | never | never |

In Raichel's draft Las Vegas had Darian Mensah 12th on its list with a chance of 0.6%, and the luck of the day did the rest. With less luck in round 1 a player like that is behind the limit of `dayReach` and not in the talk any more.

What was set after the new fit:
- **The luck of the day in round 1**: 0.7 of what the fit says. The drafts of 2020 to 2026, each played with weights that never saw it, are foretold as well as with 1: 24.4 first-rounders right (24.3), 3.1 with the right team (2.9). Picks 25 or more places ahead of the board: 1.3 a draft (1.6), in real drafts 2.6. So round 1 is a bit tamer than the real one, as Raichel wants it. In rounds 2 and 3 the noise is back at 1 (it was halved): with the right weights the big reaches are as many as in real drafts by themselves.
- **Safeties and tight ends in round 1** (`TUNING.round1`): safeties get 1.4 times the odds, tight ends 0.74 times. Of the drafts since 2015 the twelve had 17 safeties in round 1, but the six behind the weights only 3. The eight expert mocks for 2027 have 1.5 each. The AI is between them now: 1.1 a draft in tests of the six, 0.8 for 2027 (1.2 with PFF). Real teams do let high safeties slide (the ten best of those six drafts went at 1.4 times the pick of the test drafts), so some still last longer than their place.
- **The same position twice in round 1** (`TUNING.againFirst`): the Jets took two defensive tackles in 10% of the drafts with PFF, because both of theirs are out of contract. Of the 103 teams with two or more first-round picks since 2000 only three took a position twice (the Jets of 2000, the Rams of 2001, Atlanta in 2025), 3%. In test drafts it was 6% with PFF and 4% without, now 3% in both. The six drafts behind the weights have too few such teams to show it.
- **Trades** (`dealRate`, `dealTop`, `overconfidence`) and **players from behind the board** (`DEEP`, `SPECIALIST`): set again so that the counts below hold.

Does a position go too early or too late? The players from the first 40 of the boards of 2020, 2021 and 2023 to 2026, in test drafts against the real pick (1 = as real, above 1 = later than real, computed, 40 test drafts each):

| WR | OT | CB | EDGE | QB | DT | LB | IOL | RB | S | TE |
|---|---|---|---|---|---|---|---|---|---|---|
| 0.98 | 1.02 | 0.91 | 0.97 | 0.97 | 1.04 | 0.92 | 1.15 | 1.05 | 0.72 | 0.93 |

Only the safeties are clearly off, on purpose (the others are within one or two standard errors).

Picked by Claude, confirm later: the 0.7, the lift for safeties, the cut for tight ends and the rule for a second player at a position in round 1.

## Behind the short boards
The weights come from public boards of 300 names. In fall and winter the boards list 150, so from about pick 120 the teams choose among players only this app ranks (2026-12-24):
- Their places: `off_board` in `tracker/draft_model.py`. They carry `guess` in `prospects.json`.
- Being off a list of 150 says less than being off one of 300, so half of that term counts (`SHORT_BOARD`), three quarters for kickers, punters and long snappers.
- Teams look at the 150 best players left. For these players that is by how the league sees them in that draft, not by our order, so a name from far down can go.

Tested by cutting the boards of 2020 and 2023 to 2026 to 150 names (PFF model, 120 test drafts, computed). Share of the players that was drafted, by place on the extended list:

| Place | 1-100 | 101-150 | 151-200 | 201-250 | 251-300 | 301-400 | after 400 |
|---|---|---|---|---|---|---|---|
| Test drafts | 97% | 93% | 55% | 41% | 32% | 21% | 11% |
| Teams | 100% | 91% | 45% | 34% | 23% | 19% | 11% |

- In the top 100 from off the short boards: 6.0 in test drafts, 7.2 in real ones. It was 0.6 before.
- How well the drafted ones were told apart (log loss, lower is better): 0.479, was 0.558.
- By position, test against real: QB 13.2 / 12.4, RB 20.1 / 18.6, WR 33.6 / 34.0, TE 14.7 / 15.4, line 46.2 / 47.2, EDGE 26.6 / 22.0, DT 26.6 / 28.0, LB 21.3 / 23.2, CB 32.2 / 35.4, S 19.2 / 16.2, K 1.6 / 2.4, P 1.4 / 1.8, LS 0.5 / 0.4.
- Players off the short boards by the chance the draft model gives them, drafted by teams / in test drafts: 8% chance: 8% / 7%. 15%: 12% / 12%. 25%: 19% / 21%. 45%: 32% / 37%. 65%: 50% / 47%. 86%: 59% / 59%. In the 2027 class: 14%, 19%, 29%, 42%, 58% and 60% in test drafts.
- Boards of 250 names or more switch this off. Past drafts with 300 names run as before (same picks, checked).

## The export
Asked for by Raichel on 2026-12-24, because the AI feels off: a file to look through together. The **Export** button in the draft room and on the recap saves the draft as an Excel file, finished or not.
- **Picks**: every pick with the chance the team gave him, the reasons, and an empty column for your notes. **What they weighed**: the players each team had highest. **Trades**, **Your calls and offers**, **Teams** (records, needs, classes), **Class** (everyone who could go) and **About** (what every column means).
- The score is cut into thirteen parts, from the boards and the need to the day's luck (`PARTS` in `app/js/ai/why.js`). They add up to the number the AI decides with (tested).
- The draft room keeps this while it picks (`record` in `app/js/draft.js`). It changes no pick, and the simulations leave it off.
- With PFF files the export holds model ranks made from them, so it stays private. The About sheet says so.
- Code: `app/js/draft-export.js`, tested in `tests/draft-export.test.js`.

## Leaving a draft and coming back
- A mock draft is saved on this computer while it runs (at once after your own pick and when you leave the page, else every 1.5 seconds). The setup page lists your last 25: carry on with one that isn't finished, or open the recap of one that is.
- What is saved: picks, owners, trades, calls, 2028 picks, the class card's signings, the place in the random numbers, and what each team weighed (for the export). About 1 MB a draft. The players' facts and each team's view of them are drawn again from the seed, so with the same class the draft goes on exactly as it would have (tested in `tests/draft-save.test.js`).
- With a newer class the picks stay as they were, ranks and grades follow the new class, and a picked player who left it comes back from the copy the draft kept.
- **What if** (Claude's idea, 2026-12-25): go back to one of your picks and choose someone else. In the draft room the button undoes your last pick and everything since. In the recap every pick of yours has one, also those you traded away and those the AI made for you, and the finished draft stays in your list next to the new one. The luck of the day is the same again: the same choice gives the same draft to the last pick, so what changes comes from yours (tested).
- Code: `app/js/draft-save.js` (pure) and `app/js/drafts.js` (IndexedDB `md27-drafts`).

Picked by Claude, confirm later: the thirteen parts; the top eight players per pick.

## How trades work
- `app/js/ai/market.js` and `trades.js`.
- Every team values picks on a chart fitted to 353 real draft-day trades 2011-2023 (computed; 10-90% of real prices 0.91-1.14 of the chart). Each team's GM slants that chart. 2028 picks count at 0.47 of a pick at their likely slot.
- The first picks cost more than that chart says (computed: teams paid 1.19 times it for picks 1 to 5, 1.07 times for 6 to 8, 1.02 times for 9 to 12; medians of 12, 8 and 13 trades from 2011 to 2025, made before the draft or on draft day, without players). So the chart starts steeper: times 1 + 0.31 x exp(-(pick - 1) / 4), fitted to the 31 of them up to 2023. That cuts the average miss on them from 10% to 6%. Pick 1 is worth 1.31 times the old chart, pick 5 1.11 times, pick 12 1.02 times.
- A team that offers you its pick opens at its full price in rounds 1 to 3 and within 30% of it on day 3 (`openBelow`), where the smallest pick you can add is often worth more than the gap. In round 1 its chance to call also follows `dealTop`, so the first pick is never on offer and a top-five pick about once in four drafts (before: the first pick in 27 of 100). It never asks for more than 1.2 to 1.5 times what you get (`askMost`): it used to ask for pick 42 and a first-round pick of 2028 for pick 28, when you had nothing smaller. After a no the same team only calls again for the same player with a better offer.
- A buyer moves up when the player it wants will probably be gone by its own pick. It pays at most what it expects to gain, times a round factor fitted to real counts (teams overrate the right to choose; Massey and Thaler 2013).
- The seller asks the chart gap, plus more if it loves its player, or less if its tier is deep.
- Most deals that would work still don't happen. The chance per round, and per pick in round 1, is set so that the counts match real drafts.
- Veterans are traded for picks about twice a draft. The pick on the clock is the price, so most go on day 3, as in real drafts: the 32 real ones on draft days since 2011 went for pick 175 in the middle, only two for a first. Only players in the last year of their contract are on offer (a deal that ends in 2026 makes him a free agent before the draft). Test drafts (computed, 100): 1.9 a draft, 16 chart points in the middle (about pick 160), 2 in 100 drafts for a first. A team's own quarterback only goes after it took a new one in round 1, as in Arizona in 2019.
- The class grade adds what a team won or lost in trades to what it got for its picks. Before, a team that gave the first pick away for pick 110 could still get an A.
- A player's worth in that grade is half his place on the public board and half where the league had him in this draft, more at a top-three need and less where the team is set (`TUNING.grades`, estimated). With the board alone, always taking the first name on it was the best class of 32 in 30 of 30 test drafts, even with three quarterbacks behind Josh Allen. Now (computed, 20 test drafts each for four teams): always the first name is 6th on average, the best name at a need 3rd, the AI's own choice 8th, reaching 60 places 32nd.
- Your offers (`offers.js`) get the same judgement, plus:
  - counteroffers and plain reasons;
  - a memory of lowballs: three in a round and that team stops taking calls;
  - the clock: about a minute per offer, and buyers offer less as your time runs out;
  - incoming calls from teams that want your pick or want to move back to it.
- You can counter a call, and the counter to your counter, as often as you like (`counterCall` in `app/js/draft.js`, Raichel's wish of 2026-12-25). Their picks are filled in for you to change. The rules:
  - A team stands by everything it has offered in these talks, so nothing it likes as much is refused. Its last offer stays on the table until you take it, turn it down, or the team hangs up.
  - Prices are those of your own offers. A team that calls opens below its limit: in the middle there is room for 4 to 9% of the pick's value in rounds 1 to 3 (computed, 24 test drafts). It takes what is within its limit, and else each counter of its own gives up half of the room that is left (`giveIn`, estimated).
  - It counters with the smallest change that works: a pick more from you, a better one, one of its own less, or a smaller one of its own in the place of the one you asked for (new, also for your own offers: 30 of 383 test answers changed, each worth about the same or a little more to you).
  - Three lowballs end the talks, and that team doesn't call you again in that round.

## Backtest, 2024-2026 drafts (computed, 200 sims each; `node tools/backtest.mjs`)

Scored again on 2026-12-25 with the corrected past drafts. In brackets: version 1.1, before that. Real numbers are in their own column.

| Check | Target or real | 2024 | 2025 | 2026 |
|---|---|---|---|---|
| R1 players hit, one sim | 27+ | 25.3 (24.6) | 23.6 (22.6) | 24.9 (24.3) |
| Right team, one sim | | 3.1 (2.7) | 1.6 (1.8) | 2.9 (3.0) |
| Exact pick, one sim | | 3.2 (2.8) | 2.1 (1.9) | 3.0 (2.8) |
| Huddle score, one sim | | 31.4 (30.1) | 26.7 (26.3) | 30.6 (30.4) |
| R1 players hit, most likely mock | 27+ | 27 (27) | 24 (23) | 27 (27) |
| Right team, most likely mock | 5+ | 4 (4) | 1 (4) | 4 (4) |
| Huddle score, most likely mock | about 40 | 35 (35) | 26 (31) | 35 (35) |
| Real pick inside the AI's 80% range (R1) | 80% | 88% (94%) | 66% (72%) | 72% (84%) |
| Trades per draft | real 29 / 35 / 42 | 34.9 (34.1) | 34.8 (34.6) | 32.7 (32.6) |
| Quarterbacks in round 1 | real 6 / 2 / 2 | 4.6 (4.7) | 2.5 (2.7) | 1.8 (2.2) |
| QB picks ahead of board, total slots | real 14 / 27 / 25 | 3 (5) | 14 (20) | 14 (27) |
| Specialists drafted | real 4 / 4 / 3 | 4.4 (5.5) | 2.3 (4.4) | 2.2 (3.8) |
| IOL in round 1 | real 2 / 3 / 2 | 1.8 (1.7) | 0.7 (0.8) | 1.1 (1.2) |
| Reaches of 30+ spots | real 19 / 19 / 24 | 19 (22) | 19 (23) | 20 (26) |
| Falls of 30+ spots | real 2 / 5 / 4 | 3.4 (5.2) | 3.6 (6.0) | 4.2 (6.9) |

A reach is a top-100 pick taken 30 or more slots ahead of the board, a fall a top-50 player who went 30 or more slots later. The specialists are set for the 2027 class, where every kicker has a place behind the boards.

Public consensus mocks, scored the same way and made with draft-week reporting: 25-28 R1 hits, 4-11 right teams, Huddle 34-50 (computed from the copied mocks).

Offers test: every real draft-day trade is put to the AI both ways, then again 15% short (40 seeds). The offer settings were tuned on 2020-2023 and checked on 2024-2026.

| | 2024 | 2025 | 2026 | Before tuning |
|---|---|---|---|---|
| You move up with the real package: accepted / countered | 25 / 3 of 28 | 24 / 9 of 33 | 32 / 7 of 39 | 69% accepted |
| Same, 15% short: accepted | 9 | 4 | 6 | 24% |
| You move down for the real package: accepted / countered | 12.6 / 15.5 | 23.6 / 9.5 | 29.1 / 10.0 | 20% accepted |
| Same, 15% short: accepted | 3.1 | 9.6 | 3.6 | 5% |

By round (2024-2026, computed):

| | Rounds 1-3 (52 trades) | Rounds 4-7 (48 trades) |
|---|---|---|
| You move up: real accepted / 15% short accepted | 90% / 9% | 71% / 29% |
| You move down: real accepted / 15% short accepted | 76% / 5% | 53% / 29% |

On 2020-2023 (the tuning years): rounds 1-3 92% / 10% and 86% / 4%; rounds 4-7 65% / 30% and 49% / 23%.

Why day 3 can't refuse lowballs the way rounds 1-3 do (computed from real 2011-2026 trade prices on the market chart): in rounds 1-3 real prices sit within about 8% of the chart, so a 15% short offer is clearly below any real price. On day 3 they scatter from 0.9 to 1.25+ of the chart, and the buyer often throws in a late pick worth more than the gap. A 15% short version of such a trade is still at or above the going price. Even a GM who knew the market chart exactly would accept about 1 in 4 of those 15% short offers to keep 3 in 4 real deals. Tightening further costs real deals about one for one.

What changed (`TUNING.trades`, your offers only; the AI-to-AI market is untouched):
- `callPremium`: when you call to move up, the team wasn't shopping its pick. It takes no deep-tier discount, and its ask moves by this share of its pick's value: -8% in rounds 1-3, 0 on day 3. Its own ask runs a little above real prices (margin plus love for its player), so it gives a bit back in rounds 1-3.
- `fairBuy` and `fairRisk`: when you call to move back, a team with a player it likes at risk pays up to its chart gap plus 8% of your pick's value (16% on day 3), scaled by how likely its player is gone by its own pick (full at a 5% risk).

## Where it falls short
- Team matches: better since 2026-12-24 (2.5 a draft, was 1.6), but still rare. The need signal is weak next to the visits and medicals real teams act on.
- Quarterbacks: a team that is likely to change its own in spring looks settled to the AI, and the other way around.
- Reaches and falls are as many as in real drafts since 2026-12-25. The price: the 80% ranges of round 1 hold the real pick 75% of the time.
- Quarterbacks go less far ahead of the board than in real drafts (10 slots a draft together, real 22).
- Day-3 lowballs: see above. Rounds 1-3 now refuse them about 9 in 10 times.
- 2022 has no usable public board, and 2021's covers only the top 130.

## Choices made overnight without Raichel (2026-10-16, Raichel asked not to stop for questions)
- Kept real deals over refusing day-3 lowballs: day 3 accepts about 1 in 4 lowballs so it can take about 2 in 3 real deals.
- Tuned the offers on 2020-2023 and kept 2024-2026 as the check, so the reported numbers aren't fitted to the same drafts.
- Narrowed the spread only in rounds 2-3, since round 1's ranges were already on target (undone on 2026-12-25: the wide spread came from the mistake in the past drafts).
- Left the kicker test failure for a separate fix (fixed since).
