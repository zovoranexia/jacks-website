#!/usr/bin/env bash
# Nightly backup of the production stack: PostgreSQL dump + uploaded files (bank slips, product images).
#
#   ./infra/scripts/backup.sh                 # writes to ./backups (override: BACKUP_DIR=/mnt/backup)
#   0 2 * * * cd /opt/jackstl && ./infra/scripts/backup.sh >> backups/backup.log 2>&1     # cron: 02:00 server time
#
# Keeps the newest KEEP_DAYS days (default 14). COPY THE BACKUPS OFF THE SERVER (rclone / rsync / provider snapshots):
# a backup that lives only on the machine that dies is not a backup. Restore steps: docs/DEPLOYMENT.md.
set -euo pipefail

cd "$(dirname "$0")/../.."
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.production)
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

echo "[$STAMP] database…"
# custom format: compressed, and restorable table-by-table with pg_restore
"${COMPOSE[@]}" exec -T postgres pg_dump -U jackstl -d jackstl --format=custom --no-owner > "$BACKUP_DIR/db-$STAMP.dump"

# Skipped automatically when STORAGE_DRIVER=s3 (the bucket is the source of truth then — enable its versioning).
if "${COMPOSE[@]}" exec -T api sh -c 'test -d /data/uploads && [ "$(ls -A /data/uploads 2>/dev/null)" ]' 2>/dev/null; then
  echo "[$STAMP] uploads…"
  "${COMPOSE[@]}" exec -T api tar -C /data/uploads -czf - . > "$BACKUP_DIR/uploads-$STAMP.tar.gz"
fi

# refuse to call an empty dump a success
[ -s "$BACKUP_DIR/db-$STAMP.dump" ] || { echo "database dump is empty" >&2; exit 1; }

find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' \) -mtime "+$KEEP_DAYS" -delete
echo "[$STAMP] done → $BACKUP_DIR ($(du -sh "$BACKUP_DIR" | cut -f1))"
