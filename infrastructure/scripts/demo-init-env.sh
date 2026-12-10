#!/usr/bin/env bash
# =============================================================================
# Genera el .env de la DEMO con secretos aleatorios (no sobrescribe uno existente).
#   infrastructure/scripts/demo-init-env.sh <correo-admin> [dominio] [puerto-web-local] [puerto-api-local]
# El correo se usa para el superadministrador inicial y para avisos de Let's Encrypt.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/../.."
EMAIL="${1:?Uso: demo-init-env.sh <correo-admin> [dominio]}"
HOST="${2:-atylab.aliagadev.cl}"
WEB_PORT="${3:-3010}"
API_PORT="${4:-4010}"
[ -s .env ] && { echo ".env ya existe; no se modifica."; exit 1; }
[ -f .env.demo.example ] || { echo "Falta .env.demo.example"; exit 1; }

hex() { openssl rand -hex "$1"; }
# Claves de usuario que cumplen la política (≥12, mayúscula, minúscula, número y símbolo)
pwd_user() { echo "Aty#$(hex 8)Q7"; }

SUPER_PWD="$(pwd_user)"
DEMO_PWD="$(pwd_user)"

sed -e "s|^DEMO_HOST=.*|DEMO_HOST=${HOST}|" \
    -e "s|^LETSENCRYPT_EMAIL=.*|LETSENCRYPT_EMAIL=${EMAIL}|" \
    -e "s|^DEMO_WEB_PORT=.*|DEMO_WEB_PORT=${WEB_PORT}|" \
    -e "s|^DEMO_API_PORT=.*|DEMO_API_PORT=${API_PORT}|" \
    -e "s|^WEB_ORIGINS=.*|WEB_ORIGINS=https://${HOST}|" \
    -e "s|^POSTGRES_SUPERUSER_PASSWORD=.*|POSTGRES_SUPERUSER_PASSWORD=$(hex 24)|" \
    -e "s|^ATYLAB_OWNER_PASSWORD=.*|ATYLAB_OWNER_PASSWORD=$(hex 24)|" \
    -e "s|^ATYLAB_APP_PASSWORD=.*|ATYLAB_APP_PASSWORD=$(hex 24)|" \
    -e "s|^REDIS_PASSWORD=.*|REDIS_PASSWORD=$(hex 24)|" \
    -e "s|^MINIO_ROOT_USER=.*|MINIO_ROOT_USER=atylab|" \
    -e "s|^MINIO_ROOT_PASSWORD=.*|MINIO_ROOT_PASSWORD=$(hex 24)|" \
    -e "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$(hex 48)|" \
    -e "s|^MFA_ENCRYPTION_KEY=.*|MFA_ENCRYPTION_KEY=$(openssl rand -base64 32)|" \
    -e "s|^SEED_SUPERADMIN_EMAIL=.*|SEED_SUPERADMIN_EMAIL=${EMAIL}|" \
    -e "s|^SEED_SUPERADMIN_PASSWORD=.*|SEED_SUPERADMIN_PASSWORD=${SUPER_PWD}|" \
    -e "s|^DEMO_PASSWORD=.*|DEMO_PASSWORD=${DEMO_PWD}|" \
    -e "s|^BACKUP_PASSPHRASE=.*|BACKUP_PASSPHRASE=$(hex 32)|" \
    .env.demo.example > .env.tmp
chmod 600 .env.tmp
mv .env.tmp .env

cat <<MSG
.env creado (permisos 600). Guarde estas claves en un lugar seguro:
  Superadministrador:  ${EMAIL}  /  ${SUPER_PWD}   (se pide cambiarla al primer ingreso)
  Usuarios demo:       admin@demo.atylab.local y <rol>@demo.atylab.local  /  ${DEMO_PWD}
Siguiente paso: infrastructure/scripts/demo-deploy.sh
MSG
