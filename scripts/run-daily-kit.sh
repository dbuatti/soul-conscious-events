#!/bin/zsh
# LaunchAgent wrapper for the SoulFlow daily Kit broadcast.
# Runs at 08:15 Melbourne every day; send-daily-kit.mjs schedules the
# broadcast for 09:00 Melbourne (or sends immediately with SEND_NOW=1).
set -euo pipefail

PROJECT="/Users/danielebuatti/dyad-apps/Soul Conscious Events"
LOG="/Users/danielebuatti/dyad-apps/Soul Conscious Events/logs/daily-kit.log"
mkdir -p "$(dirname "$LOG")"

cd "$PROJECT"
echo "=== $(date '+%Y-%m-%d %H:%M:%S %Z') daily Kit send ===" >> "$LOG"
/usr/local/bin/node scripts/send-daily-kit.mjs >> "$LOG" 2>&1 || {
  echo "FAILED at $(date '+%Y-%m-%d %H:%M:%S %Z')" >> "$LOG"
  exit 1
}
echo "OK at $(date '+%Y-%m-%d %H:%M:%S %Z')" >> "$LOG"
