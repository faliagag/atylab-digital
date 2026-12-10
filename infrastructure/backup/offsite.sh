#!/usr/bin/env bash
# Copia externa de respaldos cifrados y de los objetos de MinIO a un almacenamiento S3 compatible
# FUERA del VPS (requisito: no depender exclusivamente del almacenamiento local).
# Requiere rclone configurado en el host con un remoto llamado "atylab-offsite" (ver docs/BACKUP.md).
set -euo pipefail
cd "$(dirname "$0")/../.."
rclone copy ./backups atylab-offsite:atylab-backups/postgres --include 'atylab_*' --immutable
echo "Copia externa completada: $(date -u +%FT%TZ)"
