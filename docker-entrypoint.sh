#!/bin/sh
set -e

# Sync the Prisma schema to the database on boot (idempotent; fails safely on
# destructive changes). Set SKIP_DB_PUSH=1 if you migrate separately.
if [ -n "$DATABASE_URL" ] && [ "$SKIP_DB_PUSH" != "1" ]; then
  echo "→ prisma db push --skip-generate"
  node ./node_modules/prisma/build/index.js db push --skip-generate || {
    echo "✗ db push failed — set SKIP_DB_PUSH=1 to skip, or fix DATABASE_URL"
    exit 1
  }
fi

exec "$@"
