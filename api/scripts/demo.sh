#!/usr/bin/env bash
# Crée une organisation fictive, prête à montrer à un client.
# Usage : ./api/scripts/demo.sh [landscaping|painting] [adresse de l'API]
set -euo pipefail

TRADE=${1:-landscaping}
API=${2:-http://localhost:8080}

case "$TRADE" in
  landscaping) COMPANY="Paysagement Boréal (démo)" ;;
  painting) COMPANY="Peinture Boréal (démo)" ;;
  *) echo "Choisissez landscaping ou painting." >&2; exit 1 ;;
esac

EMAIL="demo-$(date +%Y%m%d-%H%M%S)@example.com"
PASSWORD="Demo-$(openssl rand -hex 6)!a"

if ! ANSWER=$(curl -sS --fail-with-body -X POST "$API/api/auth/register" -H "Content-Type: application/json" -d "{
  \"firstName\": \"Alex\", \"lastName\": \"Boréal\", \"email\": \"$EMAIL\",
  \"password\": \"$PASSWORD\", \"confirmPassword\": \"$PASSWORD\",
  \"organizationName\": \"$COMPANY\", \"timeZone\": \"America/Toronto\"}"); then
  echo "Le compte n'a pas été créé. L'API est-elle démarrée à $API ? $ANSWER" >&2
  exit 1
fi

TOKEN=$(printf '%s' "$ANSWER" | sed -n 's/.*"accessToken":"\([^"]*\)".*/\1/p')
if ! ANSWER=$(curl -sS --fail-with-body -X POST "$API/api/seed/leads?count=20&trade=$TRADE" -H "Authorization: Bearer $TOKEN" -H "Content-Length: 0"); then
  echo "Les leads n'ont pas été créés. $ANSWER" >&2
  exit 1
fi

echo "La démonstration est prête : $COMPANY"
echo "  Courriel :     $EMAIL"
echo "  Mot de passe : $PASSWORD"
