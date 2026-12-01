#!/bin/sh
set -e
: "${API_PUBLIC_URL:?API_PUBLIC_URL required}"
: "${SMOKE_EMAIL:?SMOKE_EMAIL required}"
: "${SMOKE_PASSWORD:?SMOKE_PASSWORD required}"

echo "health:"; curl -fsS "$API_PUBLIC_URL/api/v1/health"; echo
TOKEN=$(curl -fsS -X POST "$API_PUBLIC_URL/api/v1/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$SMOKE_EMAIL\",\"password\":\"$SMOKE_PASSWORD\"}" | sed -E 's/.*"accessToken":"([^"]+)".*/\1/')
echo "me:"; curl -fsS "$API_PUBLIC_URL/api/v1/me" -H "Authorization: Bearer $TOKEN"; echo
echo "smoke ok"