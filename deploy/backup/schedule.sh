#!/bin/sh
# Backs up as soon as there is an organization, then once a day at BACKUP_HOUR or as soon as possible after it.
# A failed backup is tried again.
set -u
trap 'exit 0' TERM INT

is_due() {
  [ ! -e /backups/last-success ] ||
    { [ "$(date -r /backups/last-success +%F)" != "$(date +%F)" ] && [ "$(date +%H)" -ge "$BACKUP_HOUR" ]; }
}

while true; do
  wait_for=60
  if is_due; then
    backup.sh || { echo "Backup failed: trying again in 15 minutes" >&2; wait_for=900; }
  fi
  sleep "$wait_for" &
  wait $!
done
