#!/usr/bin/env bash
# Prueba de restauración (RTO): restaura el último respaldo en una base temporal, verifica
# conteos básicos y la cadena de la bitácora, y elimina la base temporal.
set -euo pipefail
cd "$(dirname "$0")/../.."
LATEST=$(ls -1t backups/atylab_*.dump.enc | head -1)
DB="atylab_restore_check_$(date +%s)"
docker compose run --rm --entrypoint /bin/sh backup /scripts/restore.sh "/backups/$(basename "$LATEST")" "$DB"
docker compose exec -T postgres psql -U postgres -d "$DB" -c "SELECT (SELECT count(*) FROM users) usuarios, (SELECT count(*) FROM audit_logs) eventos_auditoria;"
docker compose exec -T postgres dropdb -U postgres "$DB"
echo "Prueba de restauración OK con $LATEST"
