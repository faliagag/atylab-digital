#!/bin/sh
# Respaldo lógico de PostgreSQL, cifrado con AES-256 (OpenSSL, PBKDF2) y con suma SHA-256.
# Ejecutado por: docker compose run --rm backup   (cron diario del host, ver docs/BACKUP.md)
# La copia externa se sube con infrastructure/backup/offsite.sh (rclone a almacenamiento S3 externo).
set -eu
: "${BACKUP_PASSPHRASE:?Falta BACKUP_PASSPHRASE}"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
OUT="/backups/atylab_${PGDATABASE}_${STAMP}.dump.enc"
pg_dump --format=custom --compress=9 "$PGDATABASE" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$OUT"
sha256sum "$OUT" > "$OUT.sha256"
# Roles y privilegios globales (necesarios para restaurar en un servidor nuevo)
pg_dumpall --roles-only --no-role-passwords | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "/backups/atylab_roles_${STAMP}.sql.enc"
# Archivos (informes emitidos y documentos controlados), cifrados del mismo modo.
if [ -d /data/files ]; then
  tar -C /data/files -czf - . | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "/backups/atylab_files_${STAMP}.tar.gz.enc"
  sha256sum "/backups/atylab_files_${STAMP}.tar.gz.enc" > "/backups/atylab_files_${STAMP}.tar.gz.enc.sha256"
fi
find /backups -name 'atylab_*' -mtime "+${BACKUP_RETENTION_DAYS:-14}" -delete
echo "Respaldo generado: $OUT ($(du -h "$OUT" | cut -f1))"
