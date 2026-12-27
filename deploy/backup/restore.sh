#!/bin/sh
# restore.sh <name of a backup, or "latest">, with the private key in /private-key.
# Nothing is replaced until the whole backup is read and loaded, and what it replaces is kept.
set -euo pipefail

name=$1
if [ "$name" = latest ]; then
  name=$(rclone lsf "$BACKUP_REMOTE" --include "relansly-$DOMAIN-*.age" | sort | tail -n 1)
  [ -n "$name" ] || { echo "No backup of $DOMAIN in $BACKUP_REMOTE: give the name of one" >&2; exit 1; }
fi

stamp=$(date -u +%Y%m%d_%H%M%S)
before="/uploads/.before_$stamp"
sql() { psql --dbname=postgres --quiet --set=ON_ERROR_STOP=1 -c 'SET client_min_messages = error' "$@"; }
move_all() {
  for entry in "$1"/*; do
    [ ! -e "$entry" ] || mv "$entry" "$2/" || return 1
  done
}

files=current
clean_up() {
  status=$?
  set +e
  [ "$files" != restored ] || move_all /uploads /uploads/.incoming/uploads
  if [ "$files" != current ]; then
    move_all "$before" /uploads
    rmdir "$before"
    echo "The current data is back in place" >&2
  fi
  rm -rf /uploads/.incoming
  sql -c 'DROP DATABASE IF EXISTS relansly_restored'
  exit "$status"
}
trap clean_up EXIT

rm -rf /uploads/.incoming
mkdir /uploads/.incoming
echo "Reading $name"
rclone cat "$BACKUP_REMOTE/$name" | age -d -i /private-key | tar -xzpf - --numeric-owner -C /uploads/.incoming
sql -c 'DROP DATABASE IF EXISTS relansly_restored' -c 'CREATE DATABASE relansly_restored'
pg_restore --exit-on-error --no-owner --dbname=relansly_restored /uploads/.incoming/database.dump

# The files, then the database in one transaction: until it ends, everything can be put back
mkdir "$before"
files=leaving
move_all /uploads "$before"
files=restored
move_all /uploads/.incoming/uploads /uploads
chown "$(stat -c %u:%g /uploads/.incoming/uploads)" /uploads
sql -o /dev/null -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'relansly'"
sql -c "BEGIN; ALTER DATABASE relansly RENAME TO relansly_before_$stamp; ALTER DATABASE relansly_restored RENAME TO relansly; COMMIT"
files=current

echo "Restored $name"
echo "The data it replaced is kept: database relansly_before_$stamp, files $before"
