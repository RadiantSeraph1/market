#!/usr/bin/env bash
# Local PostgreSQL for development, kept in .data/ and reachable from this machine only.
set -eu
cd "$(dirname "$0")/.."
BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
BIN=${BIN:-$(dirname "$(command -v initdb)")}
PORT=${PG_PORT:-5433}
ROOT=$PWD/.data
D=$ROOT/pg
as() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }   # PostgreSQL refuses to run as root
case ${1:-start} in
start)
  mkdir -p "$D"
  if [ "$(id -u)" = 0 ]; then chown postgres "$D"; fi
  [ -f "$D/PG_VERSION" ] || as "'$BIN/initdb' -D '$D' -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null"
  as "'$BIN/pg_ctl' -D '$D' status >/dev/null" || as "'$BIN/pg_ctl' -D '$D' -l '$D/log' -o '-p $PORT -c listen_addresses=127.0.0.1 -k $D -c max_connections=200' -w start >/dev/null"
  bash scripts/dev-db.sh roles
  [ -f .env ] || cp .env.example .env
  echo "PostgreSQL is ready on 127.0.0.1:$PORT" ;;
roles)
  P="psql -h 127.0.0.1 -p $PORT -U postgres -qAt"
  $P -c "select 1 from pg_database where datname='dwalive'" | grep -q 1 || $P -c "create database dwalive"
  # Four separate logins, each limited to its own job.
  $P -c "do \$\$ begin
    if not exists (select from pg_roles where rolname='app_tenant') then create role app_tenant nologin; end if;
    if not exists (select from pg_roles where rolname='app_auth') then create role app_auth nologin; end if;
    if not exists (select from pg_roles where rolname='app_platform') then create role app_platform nologin; end if;
    if not exists (select from pg_roles where rolname='app_staff') then create role app_staff nologin; end if;
    if not exists (select from pg_roles where rolname='dwalive_staff') then create role dwalive_staff login in role app_staff; end if;
    if not exists (select from pg_roles where rolname='dwalive_web') then create role dwalive_web login in role app_tenant; end if;
    if not exists (select from pg_roles where rolname='dwalive_auth') then create role dwalive_auth login in role app_auth; end if;
    if not exists (select from pg_roles where rolname='dwalive_platform') then create role dwalive_platform login in role app_platform; end if; end \$\$"
  ;;
stop) as "'$BIN/pg_ctl' -D '$D' -m fast stop" ;;
*) echo "usage: dev-db.sh start|roles|stop"; exit 1 ;;
esac
