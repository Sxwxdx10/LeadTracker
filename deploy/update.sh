#!/bin/sh
# Backs up, then runs the version of IMAGE_TAG
set -eu
cd "$(dirname "$0")"

docker compose exec -T backup backup.sh
docker compose pull --ignore-buildable
docker compose build --pull backup
docker compose up -d --wait --remove-orphans
# A new Caddyfile is only read by a new container
docker compose up -d --wait --no-deps --force-recreate proxy
docker image prune -f > /dev/null
