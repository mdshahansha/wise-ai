#!/usr/bin/env bash
# Replaces the host database with a backup. Stop the host first.
# The current database is kept next to it as flatmate.sqlite.before-restore-<time>.
# Devices notice the replaced data on their next sync and reload it; their unsent changes are kept.
# Usage: bash scripts/restore-backup.sh data/backups/flatmate-20261205-101500.sqlite
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA_DIR="${FLATMATE_DATA_DIR:-$ROOT/data}"
BACKUP="${1:-}"

if [ -z "$BACKUP" ] || [ ! -f "$BACKUP" ]; then
  echo "Usage: bash scripts/restore-backup.sh <backup file>" >&2
  ls -1 "$DATA_DIR/backups" 2>/dev/null | tail -n 5 | sed 's/^/  available: /' >&2 || true
  exit 1
fi

PORT_IN_USE=""
if command -v lsof >/dev/null 2>&1 && lsof -t "$DATA_DIR/flatmate.sqlite" >/dev/null 2>&1; then PORT_IN_USE=1; fi
if [ -n "$PORT_IN_USE" ]; then
  echo "The host is still running (the database is open). Stop it, then run this again." >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
if [ -f "$DATA_DIR/flatmate.sqlite" ]; then
  mv "$DATA_DIR/flatmate.sqlite" "$DATA_DIR/flatmate.sqlite.before-restore-$STAMP"
  rm -f "$DATA_DIR/flatmate.sqlite-wal" "$DATA_DIR/flatmate.sqlite-shm"
fi
cp "$BACKUP" "$DATA_DIR/flatmate.sqlite"
echo "Restored $BACKUP"
echo "Previous database kept as flatmate.sqlite.before-restore-$STAMP"
echo "Start the host again with: pnpm host"
