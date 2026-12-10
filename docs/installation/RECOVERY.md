# Recuperación ante desastres

## Escenarios

| Escenario                    | Acción                                                                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Error humano / datos dañados | Restaurar el último respaldo en una base nueva, comparar y recuperar registros específicos. Nunca sobrescribir la base en uso sin autorización de gerencia. |
| Pérdida del VPS              | Nuevo VPS (DEPLOYMENT §1–2) → descargar respaldo externo → restaurar → desplegar la misma versión. Meta ≤ 8 h.                                              |
| Compromiso de seguridad      | Aislar el VPS, rotar todos los secretos (`JWT_ACCESS_SECRET` invalida sesiones), restaurar en infraestructura limpia, verificar `/audit-logs/verify`.       |

## Restauración paso a paso

```bash
cd /opt/atylab
rclone copy atylab-offsite:atylab-backups/postgres ./backups --include 'atylab_atylab_<fecha>*'
docker compose up -d postgres
docker compose run --rm --entrypoint /bin/sh backup /scripts/restore.sh /backups/<archivo>.dump.enc atylab_restaurada
# Validar: conteos, login de prueba y verificación de la bitácora
```

Para pasar a producción la base restaurada: detener `api` y `web`, renombrar bases (`ALTER DATABASE … RENAME`) con autorización registrada, ajustar `ATYLAB_DB_NAME` y levantar.

## Verificación posterior

1. `GET /api/v1/health` = ok.
2. Bitácora → **Verificar integridad**: la cadena debe ser válida.
3. Registrar el incidente y la restauración en el módulo de calidad (no conformidad), con tiempos reales de RPO/RTO.
