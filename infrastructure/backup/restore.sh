#!/bin/sh
# Restaura un respaldo cifrado en una base NUEVA (nunca sobrescribe la base en uso).
# Uso: docker compose run --rm --entrypoint /bin/sh backup /scripts/restore.sh /backups/archivo.dump.enc atylab_restore
set -eu
FILE="$1"; TARGET_DB="${2:?Indique la base de destino (p. ej. atylab_restore)}"
: "${BACKUP_PASSPHRASE:?Falta BACKUP_PASSPHRASE}"
[ -f "$FILE.sha256" ] && sha256sum -c "$FILE.sha256"
if psql -tAc "SELECT 1 FROM pg_database WHERE datname='$TARGET_DB'" | grep -q 1; then
  echo "La base $TARGET_DB ya existe. Elija otro nombre: este script no sobrescribe bases." >&2; exit 1
fi
createdb -O atylab_owner "$TARGET_DB"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$FILE" | pg_restore --exit-on-error -d "$TARGET_DB"
echo "Restaurado en $TARGET_DB. Verifique con: SELECT count(*) FROM audit_logs; y /audit-logs/verify"
