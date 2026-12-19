#!/usr/bin/env bash
# Yerel PostgreSQL'de migration ve RLS testlerini çalıştırır. Kullanım: PGHOST=... PGPORT=... PGUSER=postgres ./run.sh
set -euo pipefail
cd "$(dirname "$0")/.."
psql -q -c "drop database if exists vexora_test" -c "create database vexora_test"
psql -q -d vexora_test -v ON_ERROR_STOP=1 -f tests/stub_supabase.sql
for f in migrations/*.sql; do psql -q -d vexora_test -v ON_ERROR_STOP=1 -f "$f"; done
psql -q -d vexora_test -v ON_ERROR_STOP=1 -f tests/rls_test.sql
