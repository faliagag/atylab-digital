#!/usr/bin/env bash
# Inicialización de PostgreSQL para ATYLAB DIGITAL (se ejecuta sólo al crear el volumen).
# Separa privilegios:
#   - atylab_owner: dueño del esquema. Lo usa SÓLO el proceso de migraciones.
#   - atylab_app:   usuario de la aplicación. Sin DDL, sin UPDATE/DELETE sobre bitácoras.
# Las contraseñas provienen de variables de entorno (Docker secrets / .env no versionado).
set -euo pipefail

: "${ATYLAB_OWNER_PASSWORD:?Falta ATYLAB_OWNER_PASSWORD}"
: "${ATYLAB_APP_PASSWORD:?Falta ATYLAB_APP_PASSWORD}"
DB_NAME="${ATYLAB_DB_NAME:-atylab}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v owner_pw="$ATYLAB_OWNER_PASSWORD" -v app_pw="$ATYLAB_APP_PASSWORD" -v db="$DB_NAME" <<'SQL'
CREATE ROLE atylab_owner LOGIN PASSWORD :'owner_pw';
CREATE ROLE atylab_app LOGIN PASSWORD :'app_pw';
CREATE DATABASE :"db" OWNER atylab_owner;
SQL

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$DB_NAME" \
  -f /docker-entrypoint-initdb.d/02-grants.sql.tpl
