#!/bin/bash
# Weekly update: fetches this season again from PFF (season tables, results, the weeks played in the last 16 days or since their file was saved).
# The older get_pff scripts keep any file they already have, so they never pick up new games in a file saved earlier.
# Here a fresh answer replaces the old file, but only once it passes the same checks; an empty or failed one never does,
# nor does one that lost more than a tenth of its rows. The files it replaces stay in before-last-update until the next run.
# Uses pff_lib.sh and your PFF key exactly as those scripts do. About 430 requests, so allow 10 minutes or more.
# The Player Tracker app runs this from its File menu and counts the lines that start with updated, failed and no rows yet.
# By hand: bash get_new_data.sh. ONLY=receiving_depth/2026 in front of it fetches just the tables whose file path holds that text.
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="${PFF_ROOT:-$HOME/Downloads/pff}"
KEEP="${TRACKER_HOME:-$HOME/Library/Application Support/Player Tracker}"
[ -e "$ROOT/pff_lib.sh" ] || { echo "pff_lib.sh is missing from $ROOT"; exit 1; }
. "$ROOT/pff_lib.sh"
if [ -z "$SEASON" ]; then SEASON=$(date +%Y); [ "$(date +%-m)" -lt 8 ] && SEASON=$((SEASON-1)); fi
NFL_REGPO="1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,28,29,30,32"
TABLES="offense/summary offense/blocking offense/pass_blocking offense/run_blocking
passing/summary passing/pressure passing/allowed_pressure passing/depth passing/concept passing/detail
receiving/summary receiving/depth receiving/concept receiving/scheme receiving/coverage
rushing/summary rushing/direction
defense/summary defense/pass_rush defense/run defense/coverage defense/coverage_scheme defense/coverage_matchup
special/summary field_goal/summary kickoff/summary punting/summary return/summary"
pff_key
mkdir -p "$KEEP"
LAST="$KEEP/before-last-update"; OLD="$LAST.new"
# The files this run replaces take the place of the last run's, once there are any
keep_old() { if [ -d "$OLD" ]; then rm -rf "$LAST"; mv "$OLD" "$LAST"; fi; }
keep_old
NEW="$(mktemp -d)"; trap 'cat "$LOG" >> "$KEEP/update-log.txt"; rm -rf "$NEW"; keep_old' EXIT
# pff_lib.sh writes to the log too. It gets one without a space in its path, because the one that stays has two ("Application Support/Player Tracker")
LOG="$NEW/log.txt"; echo "--- run $(date), season $SEASON" > "$LOG"
export ROOT NEW OLD LOG
caffeinate -i -w $$ 2> /dev/null &   # the Mac stays awake until this is done

rows() { case "$1" in *.csv) grep -c '[0-9]' "$1";; *) gzip -dc "$1" 2> /dev/null | tr '{' '\n' | grep -c '"player_id"';; esac; }
# swap PATH [OLD PATH]: put the new file in place, unless it lost more than a tenth of the rows
swap() {
  local was now old="${2:-$1}"
  if [ -e "$ROOT/$old" ]; then
    was=$(rows "$ROOT/$old"); now=$(rows "$NEW/$1")
    if [ $((now * 10)) -lt $((was * 9)) ]; then
      echo "failed (PFF sent $now rows, the file on disk has $was and stays): $1" | tee -a "$LOG"; return
    fi
  fi
  [ -e "$ROOT/$1" ] && mkdir -p "$(dirname "$OLD/$1")" && cp -p "$ROOT/$1" "$OLD/$1"
  mkdir -p "$(dirname "$ROOT/$1")" && mv -f "$NEW/$1" "$ROOT/$1" && echo "updated  $1"
}
# PFF cuts the connection on its biggest table (receiving by depth, FBS season, 37 MB). Its spreadsheet export is a
# tenth of that and the tracker reads both, so a college season table that fails is asked for again that way.
as_csv() {
  local csv="${2%.json.gz}.csv" old
  curl -sSf --compressed --max-time 300 --retry 3 -o "$NEW/$csv" -H "Authorization: Bearer $PFF_API_KEY" "$1&export=true" 2>> "$LOG" || return 1
  head -n 1 "$NEW/$csv" | grep -q 'player_id' || return 1
  for old in "$csv" "$2"; do [ -e "$ROOT/$old" ] && break; done
  swap "$csv" "$old"
}
# refresh URL PATH: fetch into the temporary folder, then swap it in if it holds rows
refresh() {
  fetch "$1" "$NEW/$2" "$LOG" "$2" > /dev/null
  if [ ! -e "$NEW/$2" ]; then
    case "$2" in ncaa-*) as_csv "$1" "$2" && return;; esac
    echo "failed  $2"
  elif [ "$(saved_check "$NEW/$2")" != ok ]; then echo "no rows yet  $2"
  else swap "$2"; fi
}
export -f rows swap as_csv refresh

echo "Schedules and team grades…"
for l in ncaa nfl; do
  refresh "$API/v1/teams?league=$l&season=$SEASON" "extras/$l/$SEASON/teams.json.gz"
  refresh "$API/v1/teams/overview?league=$l&season=$SEASON" "extras/$l/$SEASON/teams_overview.json.gz"
done | tee "$NEW/out.txt"
weeks() { [ -e "$ROOT/extras/$1/$SEASON/teams.json.gz" ] && "${PYTHON:-python3}" "$HERE/recent_weeks.py" "$ROOT/extras/$1/$SEASON/teams.json.gz" "$ROOT/weekly/$1"*"/offense_summary/$SEASON"; }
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
jobs_list | grep -F -- "${ONLY:-/}" > "$NEW/jobs.txt"
echo "To fetch: $(($(wc -l < "$NEW/out.txt") + $(wc -l < "$NEW/jobs.txt"))) files."
[ -s "$NEW/jobs.txt" ] && xargs -P 5 -L 1 bash -c 'refresh "$1" "$2"' _ < "$NEW/jobs.txt" | tee -a "$NEW/out.txt"
n() { grep -c "^$1" "$NEW/out.txt"; }
echo; echo "Done: $(n updated) files updated, $(n 'no rows yet') had no games, $(n failed) failed."
[ "$(n failed)" -gt 0 ] && echo "The old files are still there for the ones that failed. See $KEEP/update-log.txt, or run this again later."
echo "The tracker reads the new files by itself when it opens."
