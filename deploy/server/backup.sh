#!/bin/bash
# Nightly copy of the database and the pictures into /opt/aap/backups/<date>, kept 14 days.
# Putting one back on a freshly installed server: see README.md.
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd); cd "$DIR"; umask 077; D=$(date +%F); OUT=$DIR/backups/$D
PW=$(grep '^POSTGRES_PASSWORD=' .env | cut -d= -f2-)
rm -rf "$OUT.part"; mkdir -p "$OUT.part"
AAP_BASE=$(dirname "$DIR") AAP_OUT=$OUT.part AAP_EXTRA=storage.objects OLD_DB_URL="postgresql://postgres:$PW@127.0.0.1:5432/postgres" bash 2-export.sh
tar -czf "$OUT.part/files.tgz" volumes/storage
cp .env "$OUT.part/env"
rm -rf "$OUT"; mv "$OUT.part" "$OUT"
find backups -mindepth 1 -maxdepth 1 -mtime +14 -exec rm -rf {} +
echo "$(date -Is) ok $(du -sh "$OUT" | cut -f1)"
