#!/bin/sh
# The database and the uploaded files in one encrypted archive, kept here and sent to BACKUP_REMOTE.
set -euo pipefail
fail() { echo "$1" >&2; exit 1; }

# Without a colon, rclone would write in this container and call it a success
case "$BACKUP_REMOTE" in *:*) ;; *) fail "BACKUP_REMOTE must be a remote and its folder, such as offsite:backups" ;; esac
[ "$BACKUP_KEEP_DAYS" -ge 1 ] && [ "$BACKUP_KEEP_DAYS_HERE" -ge 1 ] || fail "Backups must be kept at least 1 day"

exec 9> /backups/.lock
flock 9
find /backups -name '*.part' -delete

# A new server has nothing to back up. An empty backup would become the latest one, just when the data of
# the old server has to be restored.
sql() { psql --dbname=relansly -qtA --set=ON_ERROR_STOP=1 -c "$1"; }
organizations=0
migrated=$(sql "SELECT to_regclass('\"Organizations\"') IS NOT NULL")
if [ "$migrated" = t ]; then
  organizations=$(sql 'SELECT count(*) FROM "Organizations"')
fi
if [ "$organizations" -eq 0 ]; then
  [ ! -e /backups/last-success ] || fail "The database is empty, and it was not at the last backup"
  touch /backups/nothing-yet
  exit
fi

# With the domain, a server that tries a restore can't take the place of the real one in the storage
prefix="relansly-$DOMAIN-"
name="$prefix$(date -u +%Y-%m-%dT%H%M%SZ).tar.gz.age"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# The database first: a file added in the meantime is only extra, while a missing one would be lost.
# Status 1 is a file deleted by a user while it was read.
pg_dump --format=custom --compress=0 --dbname=relansly --file="$work/database.dump"
ln -s /uploads "$work/uploads"
{ tar -chf - -C "$work" --exclude='uploads/.*' database.dump uploads || [ $? -eq 1 ]; } |
  gzip | age -r "$BACKUP_PUBLIC_KEY" > "/backups/$name.part"
mv "/backups/$name.part" "/backups/$name"

rclone copyto "/backups/$name" "$BACKUP_REMOTE/$name"
touch /backups/last-success
echo "Backup sent: $name ($(du -h "/backups/$name" | cut -f1))"

# Only after a success, so that old backups stay when new ones fail. The storage may refuse deletions.
find /backups -name 'relansly-*.age' -mtime "+$BACKUP_KEEP_DAYS_HERE" -delete
rclone delete "$BACKUP_REMOTE" --include "$prefix*.age" --min-age "${BACKUP_KEEP_DAYS}d" ||
  echo "The backup is good, but the old ones could not be deleted from the storage" >&2
