#!/bin/bash
# Proves the deployment with the images in API_IMAGE and WEB_IMAGE: https, files that survive an update, and a new
# server that gets everything back from the backup of the old one. Uses its own project, ports, settings and volumes.
set -euo pipefail
source_dir=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
cp -r "$source_dir/." "$work/"
cd "$work"
rm -f .env backup.env

export COMPOSE_PROJECT_NAME=relansly-test COMPOSE_FILE=docker-compose.yml:test.yml
site=https://localhost:18443
mkdir offsite broken

cleanup() {
  status=$?
  if [ $status -ne 0 ]; then docker compose ps -a; docker compose logs --tail 60; fi
  docker compose down -v --remove-orphans > /dev/null 2>&1 || true
  docker run --rm -v "$work:/work" --entrypoint rm postgres:15-alpine -rf /work/offsite || true
  rm -rf "$work"
  exit $status
}
trap cleanup EXIT

cat > test.yml <<'YAML'
services:
  backup:
    volumes: ["./offsite:/offsite", "./broken:/usr/local/sbin:ro"]
YAML
docker build -q -t relansly-test-tools backup > /dev/null
docker run --rm relansly-test-tools age-keygen > private.key 2> /dev/null
cat > .env <<ENV
DOMAIN=localhost
HTTP_PORT=18080
HTTPS_PORT=18443
NETWORK_PREFIX=172.30.48
POSTGRES_PASSWORD=$(openssl rand -hex 16)
JWT_SECRET_KEY=$(openssl rand -base64 48)
SMTP_HOST=localhost
EMAIL_FROM=test@example.com
BACKUP_PUBLIC_KEY=$(sed -n 's/^# public key: //p' private.key)
BACKUP_REMOTE=:local:/offsite
ENV

say() { printf '\n== %s\n' "$1"; }
fail() { echo "FAILED: $1" >&2; exit 1; }
# The certificate of "localhost" is signed by Caddy itself
call() { curl -sSk --fail-with-body --max-time 30 "$@"; }
sign_in() {
  call "$site/api/auth/login" -H 'Content-Type: application/json' -D headers.txt \
    -d '{"email":"ada@example.com","password":"TestPassword123!","organizationDomain":"acme"}' | jq -er '.accessToken'
}
download() { call "$site/api/attachments/$attachment/download" -H "Authorization: Bearer $1" -o downloaded.txt && cmp contract.txt downloaded.txt; }

say 'Start a new server'
docker compose build -q backup
docker compose up -d --wait
[ "$(curl -s -o /dev/null -w '%{http_code}' http://localhost:18080/login)" = 308 ] || fail 'http does not lead to https'
call "$site/login" | grep -q Relansly || fail 'the web app does not answer'
call "$site/health" | grep -q Healthy || fail 'the API does not answer'
if docker compose exec -T web grep -rlq 'http://localhost:8080' .next/static; then fail 'the web app calls an address of its own'; fi

say 'Create an organization and store a file'
call "$site/api/auth/register" -H 'Content-Type: application/json' -o /dev/null \
  -d '{"firstName":"Ada","lastName":"Lovelace","email":"ada@example.com","password":"TestPassword123!","confirmPassword":"TestPassword123!","organizationName":"Acme","organizationDomain":"acme"}'
token=$(sign_in)
grep -i '^set-cookie: refreshToken' headers.txt | grep -i 'secure' | grep -iq 'httponly' || fail 'the session cookie is not protected'
stage=$(call "$site/api/kanban/stages" -H "Authorization: Bearer $token" | jq -er '.[0].id')
lead=$(call "$site/api/leads" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' \
  -d "{\"title\":\"Grace\",\"firstName\":\"Grace\",\"lastName\":\"Hopper\",\"stageId\":\"$stage\"}" | jq -er '.id')
echo "Signed $RANDOM" > contract.txt
upload() { call "$site/api/attachments" -H "Authorization: Bearer $token" -F "leadId=$lead" -F 'file=@contract.txt;type=text/plain' | jq -er '.id'; }
first=$(upload)
attachment=$first

say 'Update: new containers, same files'
keys() { docker compose exec -T api ls /home/appuser/.aspnet/DataProtection-Keys; }
keys_before=$(keys)
docker compose up -d --wait --force-recreate api web proxy
download "$token" || fail 'the file is lost after an update'
[ -n "$keys_before" ] && [ "$(keys)" = "$keys_before" ] || fail 'password reset links stop working after an update'

say 'Back up, then lose the server'
if docker compose exec -T -e PGPASSWORD=wrong backup backup.sh; then fail 'a backup that can not read the database is a success'; fi
if docker compose exec -T -e BACKUP_REMOTE=offsite backup backup.sh; then fail 'a backup that stays in its container is a success'; fi
docker compose exec -T backup backup.sh
archive=$(docker compose exec -T backup sh -c 'ls /offsite | tail -n 1')
docker compose exec -T backup head -c 21 "/offsite/$archive" | grep -q '^age-encryption.org' || fail 'the backup is not encrypted'
docker compose down -v

say 'Restore on a new server'
CONFIRM=yes ./restore.sh private.key
token=$(sign_in)
call "$site/api/leads/$lead" -H "Authorization: Bearer $token" | jq -e '.lastName == "Hopper"' > /dev/null || fail 'the lead is not restored'
download "$token" || fail 'the file is not restored'

say 'A restore that fails changes nothing'
echo "Newer than the backup" > contract.txt
attachment=$(upload) || fail 'the API can not add a file after a restore'
if CONFIRM=yes ./restore.sh "$source_dir/README.md"; then fail 'a wrong key is accepted'; fi
download "$token" || fail 'a wrong key changes the data'
# The last step fails, once the files are already replaced
printf '#!/bin/sh\ncase "$*" in *RENAME*) exit 1 ;; esac\nexec /usr/local/bin/psql "$@"\n' > broken/psql
chmod +x broken/psql
if CONFIRM=yes ./restore.sh private.key; then fail 'a failed step is a success'; fi
download "$token" || fail 'a restore that failed at its last step changes the files'
rm broken/psql

say 'What a restore replaces is kept'
CONFIRM=yes ./restore.sh private.key
docker compose exec -T backup sh -c 'cat $(find /uploads/.before_* -type f)' | grep -q 'Newer than the backup' || fail 'the replaced files are lost'
[ "$(docker compose exec -T postgres psql -U relansly -tAc "SELECT count(*) FROM pg_database WHERE datname LIKE 'relansly_before_%'")" = 2 ] || fail 'a replaced database is lost'
attachment=$first
token=$(sign_in)
call -X DELETE "$site/api/attachments/$attachment" -H "Authorization: Bearer $token" -o /dev/null || fail 'the API does not own the restored files'
[ "$(docker compose exec -T api sh -c 'find uploads -type f ! -path "*/.*"' | wc -l)" = 0 ] || fail 'a deleted file is still on the disk'

say 'Everything works'
