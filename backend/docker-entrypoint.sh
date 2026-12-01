#!/bin/sh
set -e

if [ "${MIGRATE_ONLY:-0}" = "1" ]; then
  exec node dist/db/migrate.js
fi

if [ "${SEED_ONLY:-0}" = "1" ]; then
  exec node dist/db/seed.js
fi

if [ "${RUN_MIGRATIONS_ON_BOOT:-0}" = "1" ]; then
  node dist/db/migrate.js
fi

exec node dist/server.js
