# Respaldos

Objetivos: **RPO ≤ 24 h**, **RTO ≤ 8 h**.

| Qué                              | Cómo                                                                                                                                                              | Frecuencia                   |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| PostgreSQL                       | `docker compose run --rm backup` → `pg_dump` formato custom, cifrado AES-256-CBC + PBKDF2 (200 000 iteraciones), suma SHA-256, roles globales aparte              | Diario 02:00 (hora de Chile) |
| Copia externa                    | `infrastructure/backup/offsite.sh` → `rclone` a almacenamiento S3 compatible **fuera del VPS** con bloqueo de objetos/versionado                                  | Diario 03:00                 |
| Archivos (informes y documentos) | El mismo `backup` empaqueta el volumen `appfiles` (`tar` + AES-256-CBC + SHA-256) como `atylab_files_<fecha>.tar.gz.enc`; la copia externa lo sube junto al resto | Diario 02:00                 |
| Configuración                    | `.env` cifrado y guardado en bóveda de contraseñas de la gerencia                                                                                                 | En cada cambio               |

Retención local: `BACKUP_RETENTION_DAYS` (14). Retención externa sugerida: 30 diarios + 12 mensuales.

## Cron del host (usuario atylab)

```
0 2 * * * cd /opt/atylab && docker compose run --rm backup >> /var/log/atylab-backup.log 2>&1
0 3 * * * /opt/atylab/infrastructure/backup/offsite.sh >> /var/log/atylab-backup.log 2>&1
0 4 * * 0 /opt/atylab/infrastructure/scripts/check-restore.sh >> /var/log/atylab-restore-check.log 2>&1
```

La prueba semanal restaura el último respaldo en una base temporal, cuenta registros y la elimina.

## Restaurar archivos

```
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE \
  -in backups/atylab_files_<fecha>.tar.gz.enc | tar -xzf - -C <directorio del volumen appfiles>
```

Cada archivo tiene su SHA-256 en la tabla `stored_files`: si un archivo restaurado no coincide, la descarga lo informa (`INTEGRIDAD_ARCHIVO`).

## Clave de cifrado

`BACKUP_PASSPHRASE` debe guardarse **fuera del VPS** (dos custodios). Sin ella los respaldos son irrecuperables.

## Insumo pendiente de ATYLAB

Proveedor y credenciales del almacenamiento externo S3 compatible para configurar el remoto `atylab-offsite` de rclone.
