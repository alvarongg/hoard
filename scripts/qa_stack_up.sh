#!/bin/sh
# Throwaway QA stack on the Unraid host: Postgres copy of the prod DB + backend (branch code
# bind-mounted over the prod image) + nginx serving the built frontend. Nothing here writes to
# the production containers or volumes (pg_dump only reads; uploads are mounted read-only).
# Usage: qa_stack_up.sh up | down      Reachable only on the docker network hoardqa as http://qa-nginx (no host port).
set -eu
ROOT=${QA_ROOT:-/mnt/user/appdata/hoard-qa/rehearsal}
NET=hoardqa
PROD_DB=${PROD_DB_CONTAINER:-hoard_db}
IMAGE=${BACKEND_IMAGE:-hoard-backend}

down() {
  docker rm -f qa-nginx qa-backend qa-db >/dev/null 2>&1 || true
  docker network rm "$NET" >/dev/null 2>&1 || true
}

up() {
  down
  docker network create "$NET" >/dev/null
  docker run -d --name qa-db --network "$NET" -e POSTGRES_USER=hoard \
    -e POSTGRES_PASSWORD=qa-throwaway -e POSTGRES_DB=hoard postgres:14-alpine >/dev/null
  until docker exec qa-db pg_isready -U hoard >/dev/null 2>&1; do sleep 1; done
  sleep 2
  docker exec "$PROD_DB" pg_dump -U hoard -d hoard | docker exec -i qa-db psql -q -U hoard -d hoard >/dev/null
  SECRET=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
  docker run -d --name qa-backend --network "$NET" -w /app \
    -e DATABASE_URL=postgresql+asyncpg://hoard:qa-throwaway@qa-db:5432/hoard \
    -e SECRET_KEY="$SECRET" -e OFFLINE_MODE=true -e UPLOAD_DIR=/app/uploads \
    -e ADMIN_USERNAME=qa-admin -e ADMIN_PASSWORD="$SECRET" \
    -v "$ROOT/backend:/app" -v hoard_uploads:/app/uploads:ro \
    --entrypoint uvicorn "$IMAGE" main:app --host 0.0.0.0 --port 8000 >/dev/null
  cat > "$ROOT/nginx.conf" <<'CONF'
events { worker_connections 256; }
http {
  include /etc/nginx/mime.types;
  server {
    listen 80;
    location /api/ { proxy_pass http://qa-backend:8000; proxy_set_header Host $host; }
    location /uploads/ { alias /usr/share/nginx/uploads/; }
    location / { root /usr/share/nginx/html; try_files $uri /index.html; }
  }
}
CONF
  docker run -d --name qa-nginx --network "$NET" \
    -v "$ROOT/nginx.conf:/etc/nginx/nginx.conf:ro" \
    -v "$ROOT/frontend/dist:/usr/share/nginx/html:ro" \
    -v hoard_uploads:/usr/share/nginx/uploads:ro nginx:alpine >/dev/null
  echo "qa stack up: http://qa-nginx on network hoardqa"
}

case "${1:-}" in
  up) up ;;
  down) down ;;
  *) echo "usage: $0 up|down" >&2; exit 2 ;;
esac
