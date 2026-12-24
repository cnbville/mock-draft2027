#!/bin/bash
# Weekly update: fetches this season again from PFF (season tables, the weeks played in the last 16 days, results).
# The older get_pff scripts keep any file they already have, so they never pick up new games in a file saved earlier.
# Here a fresh answer replaces the old file, but only once it passes the same checks; an empty or failed one never does,
# nor does one that lost more than a tenth of its rows. The files it replaces stay in before-last-update until the next run.
# Uses pff_lib.sh and your PFF key exactly as those scripts do. About 430 requests, so allow 10 minutes or more.
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="${PFF_ROOT:-$(dirname "$HERE")}"
. "$ROOT/pff_lib.sh" || { echo "pff_lib.sh is missing from $ROOT"; exit 1; }
if [ -z "$SEASON" ]; then SEASON=$(date +%Y); [ "$(date +%-m)" -lt 8 ] && SEASON=$((SEASON-1)); fi
NFL_REGPO="1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,28,29,30,32"
TABLES="offense/summary offense/blocking offense/pass_blocking offense/run_blocking
passing/summary passing/pressure passing/allowed_pressure passing/depth passing/concept passing/detail
receiving/summary receiving/depth receiving/concept receiving/scheme receiving/coverage
rushing/summary rushing/direction
defense/summary defense/pass_rush defense/run defense/coverage defense/coverage_scheme defense/coverage_matchup
special/summary field_goal/summary kickoff/summary punting/summary return/summary"
pff_key
NEW="$(mktemp -d)"; trap 'rm -rf "$NEW"' EXIT
OLD="$HERE/before-last-update"
LOG="$HERE/update-log.txt"; echo "--- run $(date), season $SEASON" >> "$LOG"
export ROOT NEW OLD LOG
caffeinate -i -w $$ 2> /dev/null &   # the Mac stays awake until this is done

rows() { gzip -dc "$1" 2> /dev/null | tr '{' '\n' | grep -c '"player_id"'; }
# refresh URL PATH: fetch into the temporary folder, then swap it in if it holds rows
refresh() {
  local was now
  fetch "$1" "$NEW/$2" "$LOG" "$2" > /dev/null
  if [ ! -e "$NEW/$2" ]; then echo "failed  $2"; return; fi
  if [ "$(saved_check "$NEW/$2")" != ok ]; then echo "no rows yet  $2"; return; fi
  if [ -e "$ROOT/$2" ]; then
    was=$(rows "$ROOT/$2"); now=$(rows "$NEW/$2")
    if [ $((now * 10)) -lt $((was * 9)) ]; then
      echo "failed (PFF sent $now rows, the file on disk has $was and stays): $2" | tee -a "$LOG"; return
    fi
    mkdir -p "$(dirname "$OLD/$2")" && cp -p "$ROOT/$2" "$OLD/$2"
  fi
  mkdir -p "$(dirname "$ROOT/$2")" && mv -f "$NEW/$2" "$ROOT/$2" && echo "updated  $2"
}
export -f rows refresh

echo "Schedules and team grades…"
for l in ncaa nfl; do
  refresh "$API/v1/teams?league=$l&season=$SEASON" "extras/$l/$SEASON/teams.json.gz"
  refresh "$API/v1/teams/overview?league=$l&season=$SEASON" "extras/$l/$SEASON/teams_overview.json.gz"
done | tee "$NEW/out.txt"
weeks() { [ -e "$ROOT/extras/$1/$SEASON/teams.json.gz" ] && python3 "$HERE/recent_weeks.py" "$ROOT/extras/$1/$SEASON/teams.json.gz"; }
NCAA_W="$(weeks ncaa)"; NFL_W="$(weeks nfl)"
echo "College weeks: ${NCAA_W:-none}. NFL weeks: ${NFL_W:-none}."

jobs_list() {
  for w in $NCAA_W; do echo "$API/v1/games?league=ncaa&season=$SEASON&week=$w extras/ncaa/$SEASON/games/week-$w.json.gz"; done
  for w in $NFL_W; do echo "$API/v1/games?league=nfl&season=$SEASON&week=$w extras/nfl/$SEASON/games/week-$w.json.gz"; done
  for t in $TABLES; do n=$(echo "$t" | tr '/' '_')
    if [ -n "$NFL_W" ]; then
      echo "$API/v1/facet/$t?league=nfl&season=$SEASON&week=$NFL_REGPO nfl/$n/$SEASON.json.gz"
      for w in $NFL_W; do echo "$API/v1/facet/$t?league=nfl&season=$SEASON&week=$w weekly/nfl/$n/$SEASON/week-$w.json.gz"; done
    fi
    [ -n "$NCAA_W" ] && for d in fbs fcs; do
      echo "$API/v1/facet/$t?league=ncaa&season=$SEASON&division=$d ncaa-$d/$n/$SEASON.json.gz"
      for w in $NCAA_W; do echo "$API/v1/facet/$t?league=ncaa&season=$SEASON&week=$w&division=$d weekly/ncaa-$d/$n/$SEASON/week-$w.json.gz"; done
    done
  done
}
jobs_list | xargs -P 5 -L 1 bash -c 'refresh "$1" "$2"' _ | tee -a "$NEW/out.txt"
n() { grep -c "^$1" "$NEW/out.txt"; }
echo; echo "Done: $(n updated) files updated, $(n 'no rows yet') had no games, $(n failed) failed."
[ "$(n failed)" -gt 0 ] && echo "The old files are still there for the ones that failed. See $LOG, or run this again later."
echo "Now open the tracker: it reads the new files by itself."
