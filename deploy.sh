#!/bin/bash
# Deploy manual de SClub a produccion.
# Prerrequisitos:
#  - `docker login` al registry (si las imagenes son privadas).
#  - `deploy.env` completado (copiar de deploy.env.example). API_PROD_URL = ORIGEN sin /api (ej. https://sclub.supernovatel.com).
#  - En el servidor: `deploy.env` remoto NO se usa; el remoto lee `.env` (debe incluir DOCKER_USER) y `.env.version`.
#  - Red externa `red-interna` y Nginx/PostgreSQL/MinIO compartidos ya corriendo en el servidor.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_ENV_FILE="${DEPLOY_ENV_FILE:-$SCRIPT_DIR/deploy.env}"

if [ ! -f "$DEPLOY_ENV_FILE" ]; then
  echo "Missing deploy env file: $DEPLOY_ENV_FILE"
  echo "Copy deploy.env.example to deploy.env and fill values."
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "$DEPLOY_ENV_FILE"
set +a

: "${DOCKER_USER:?DOCKER_USER is required}"
: "${IMAGE_BACKEND:?IMAGE_BACKEND is required}"
: "${IMAGE_FRONTEND:?IMAGE_FRONTEND is required}"
: "${SERVER_USER:?SERVER_USER is required}"
: "${SERVER_IP:?SERVER_IP is required}"
: "${SERVER_PATH:?SERVER_PATH is required}"
: "${API_PROD_URL:?API_PROD_URL is required}"

VERSION="$(date +%Y%m%d%H%M)"
BACKEND_IMAGE="$DOCKER_USER/$IMAGE_BACKEND:$VERSION"
FRONTEND_IMAGE="$DOCKER_USER/$IMAGE_FRONTEND:$VERSION"

echo "1. Building images: $VERSION"
docker build -t "$BACKEND_IMAGE" ./backend
docker push "$BACKEND_IMAGE"

docker build -t "$FRONTEND_IMAGE" \
  --build-arg VITE_API_BASE_URL="$API_PROD_URL" \
  --build-arg VITE_APP_NAME="${VITE_APP_NAME:-SClub}" \
  --build-arg VITE_LIVE_POLL_MS="${VITE_LIVE_POLL_MS:-3000}" \
  ./frontend
docker push "$FRONTEND_IMAGE"

echo "2. Deploying to $SERVER_USER@$SERVER_IP:$SERVER_PATH"
ssh "$SERVER_USER@$SERVER_IP" "SERVER_PATH=$SERVER_PATH VERSION=$VERSION bash -s" << 'EOF'
set -euo pipefail
  cd "$SERVER_PATH"

  if ! grep -qE '^DOCKER_USER=' .env; then
    echo "ERROR: DOCKER_USER is required in remote .env (same value as deploy.env)"
    exit 1
  fi

  RUN_SEED_ON_DEPLOY=0
  if [ -f .env ]; then
    value=$(grep -E '^RUN_SEED_ON_DEPLOY=' .env | tail -n 1 | cut -d= -f2- | tr -d '\r')
    if [ -n "${value:-}" ]; then
      RUN_SEED_ON_DEPLOY="$value"
    fi
  fi

  echo "APP_VERSION=$VERSION" > .env.version

  echo "Pulling images ($VERSION)..."
  docker compose --env-file .env --env-file .env.version pull

  echo "Applying migrations..."
  docker compose --env-file .env --env-file .env.version --profile tools run --rm backend-migrate </dev/null

echo "Starting services..."
  docker compose --env-file .env --env-file .env.version up -d --wait

  if [ "${RUN_SEED_ON_DEPLOY:-0}" = "1" ] || [ "${RUN_SEED_ON_DEPLOY:-0}" = "true" ] || [ "${RUN_SEED_ON_DEPLOY:-0}" = "TRUE" ]; then
    echo "Running seed..."
    docker compose --env-file .env --env-file .env.version --profile tools run --rm backend-seed </dev/null
  else
    echo "Seed skipped (set RUN_SEED_ON_DEPLOY=1 to run)"
  fi

  docker image prune -f
EOF

echo "3. Deploy complete: $VERSION"
