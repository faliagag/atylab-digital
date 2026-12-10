#!/usr/bin/env bash
# =============================================================================
# Despliega la DEMO de ATYLAB DIGITAL en un VPS con Docker, bajo un solo dominio.
#   1. Copie .env.demo.example a .env y complete los secretos y DEMO_HOST.
#   2. Apunte el registro DNS A de DEMO_HOST a la IP del VPS.
#   3. Ejecute:  infrastructure/scripts/demo-deploy.sh
# Es repetible: vuelve a construir, migra y sólo carga datos demo si faltan.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/../.."

[ -f .env ] || { echo "Falta .env (copie .env.demo.example)"; exit 1; }
# Lee sólo las variables que usa este script (el .env no se ejecuta como shell).
envget() { { grep -E "^$1=" .env || true; } | tail -n 1 | cut -d= -f2- | sed -E 's/[[:space:]]+#.*$//; s/^"(.*)"$/\1/'; }
for v in DEMO_HOST LETSENCRYPT_EMAIL DEMO_PASSWORD DEMO_WEB_PORT DEMO_API_PORT MINIO_IMAGE; do
  val="$(envget "$v")"; if [ -n "$val" ]; then export "$v=$val"; fi
done
: "${DEMO_HOST:?Defina DEMO_HOST en .env}"
AAPANEL=false; [ "${1:-}" = "--aapanel" ] && AAPANEL=true
$AAPANEL || : "${LETSENCRYPT_EMAIL:?Defina LETSENCRYPT_EMAIL en .env}"
: "${DEMO_PASSWORD:?Defina DEMO_PASSWORD en .env}"

if $AAPANEL; then
  DC="docker compose -f docker-compose.yml -f docker-compose.aapanel.yml"
else
  DC="docker compose -f docker-compose.yml -f docker-compose.demo.yml"
fi
render() { sed "s/\${DEMO_HOST}/${DEMO_HOST}/g" "infrastructure/nginx/demo/$1.conf.template" > "infrastructure/nginx/demo/$1.conf"; }

echo "==> Construyendo imágenes"
$DC build web api migrate

echo "==> Imagen de MinIO"
# MinIO dejó de publicar imágenes gratuitas en Docker Hub: se usa la primera etiqueta que exista.
if [ -z "${MINIO_IMAGE:-}" ]; then
  for img in minio/minio:RELEASE.2025-04-22T22-12-26Z quay.io/minio/minio:RELEASE.2025-09-07T16-13-09Z quay.io/minio/minio:latest minio/minio:latest; do
    if docker pull -q "$img" >/dev/null 2>&1; then MINIO_IMAGE="$img"; break; fi
  done
fi
: "${MINIO_IMAGE:?No se pudo descargar una imagen de MinIO; defina MINIO_IMAGE en .env}"
export MINIO_IMAGE; echo "    usando $MINIO_IMAGE"

echo "==> Base de datos: migraciones y semilla estructural"
$DC up -d postgres redis minio
$DC run --rm migrate

if $AAPANEL; then
  echo "==> Levantando API (127.0.0.1:${DEMO_API_PORT:-4010}) y web (127.0.0.1:${DEMO_WEB_PORT:-3010})"
  $DC up -d api web
  # La API debe responder antes de cargar el contenido demo.
  for i in $(seq 1 30); do curl -fsS http://127.0.0.1:${DEMO_API_PORT:-4010}/api/v1/health >/dev/null && break; sleep 3; done
else
  echo "==> Certificado TLS para ${DEMO_HOST}"
  rm -f infrastructure/nginx/demo/https.conf
  render http
  $DC up -d api web nginx
  if [ ! -f "/etc/letsencrypt/live/${DEMO_HOST}/fullchain.pem" ]; then
    $DC run --rm certbot certonly --webroot -w /var/www/certbot -d "${DEMO_HOST}" \
      --email "${LETSENCRYPT_EMAIL}" --agree-tos --non-interactive
  fi
  render https
  $DC exec nginx nginx -s reload
fi

echo "==> Usuarios y contenido de demostración"
$DC run --rm migrate npx tsx src/database/seed-demo.ts
$DC run --rm -e DEMO_API_URL=http://api:4000 migrate npx tsx src/database/seed-demo-content.ts

echo "Listo: https://${DEMO_HOST}  (intranet: https://${DEMO_HOST}/login)"
