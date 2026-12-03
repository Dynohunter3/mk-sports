#!/usr/bin/env bash
# Runs the migrations and the database tests on a throwaway database.
# Needs a PostgreSQL server (15 or newer) you can create databases on; point PGHOST/PGPORT/PGUSER at it.
#   PGHOST=/var/run/postgresql PGUSER=postgres supabase/tests/run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db="${MK_TEST_DB:-mk_live_test}"
psql -v ON_ERROR_STOP=1 -qAt -d postgres -c "drop database if exists $db" -c "create database $db"
run() { psql -v ON_ERROR_STOP=1 -q -o /dev/null -d "$db" -f "$1"; }
run "$here/shim.sql"
for f in "$here"/../migrations/*.sql; do run "$f"; done
for f in "$here"/test_*.sql; do
  echo "== $(basename "$f")"
  run "$f"
done
psql -qAt -d postgres -c "drop database $db"
echo "database tests passed"
