#!/bin/sh
set -e
: "${DATABASE_URL:?DATABASE_URL required}"
: "${S3_BUCKET:?S3_BUCKET required}"
: "${MINIO_ROOT_USER:?MINIO_ROOT_USER required}"
: "${MINIO_ROOT_PASSWORD:?MINIO_ROOT_PASSWORD required}"
: "${S3_ENDPOINT:?S3_ENDPOINT required}"

DATE="$(date +%Y%m%d%H%M)"
DIR="${BACKUP_DIR:-/backups}"
mkdir -p "$DIR"

echo "pg_dump -> $DIR/sclub-$DATE.sql"
pg_dump "$DATABASE_URL" -Fc -f "$DIR/sclub-$DATE.dump"

echo "minio mirror -> $DIR/minio-$DATE"
mc alias set backup "$S3_ENDPOINT" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
mc mirror --overwrite backup/"$S3_BUCKET" "$DIR/minio-$DATE" >/dev/null

find "$DIR" -type f -mtime +7 -delete
echo "backup done"