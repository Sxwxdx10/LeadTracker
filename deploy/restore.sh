#!/bin/sh
# Puts back the database and the files of a backup: ./restore.sh <private key file> [name of the backup]
set -eu
cd "$(dirname "$0")"

key=${1:?Usage: ./restore.sh <private key file> [name of the backup]}
backup=${2:-latest}
[ -r "$key" ] || { echo "Can't read $key" >&2; exit 1; }
key=$(realpath "$key")

docker compose build -q backup
echo "The last backups in the storage:"
docker compose run --rm -T --no-deps backup \
  sh -c "rclone lsf --format tps \"\$BACKUP_REMOTE\" --include 'relansly-*.age' | sort | tail -n 5"

if [ "${CONFIRM:-}" != yes ]; then
  printf 'This replaces the current data with the backup "%s". Type "restore" to go on: ' "$backup"
  read -r answer
  [ "$answer" = restore ] || { echo "Nothing changed"; exit 1; }
fi

docker compose up -d --wait postgres
docker compose stop proxy api backup
# The app starts again even when the restore fails: the current data is then still in place
status=0
docker compose run --rm -T --no-deps -v "$key:/private-key:ro" backup restore.sh "$backup" || status=$?
docker compose up -d --wait
exit "$status"
