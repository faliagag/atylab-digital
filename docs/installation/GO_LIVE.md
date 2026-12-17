# Lista de verificación para la puesta en producción

Esta lista se completa **antes** del primer ingreso de usuarios reales. Cada punto lo marca la persona responsable, con fecha (DD-MM-AAAA). Ningún punto se da por cumplido sin la evidencia indicada. La puesta en producción requiere la autorización explícita de la dirección de ATYLAB.

## 1. Servidor y red

- [ ] VPS con Ubuntu LTS actualizado, acceso SSH sólo con llave, sin ingreso de `root` por contraseña. Evidencia: `sshd -T | grep -E 'passwordauthentication|permitrootlogin'`.
- [ ] Cortafuegos que sólo permite 22 (idealmente restringido por IP), 80 y 443. Evidencia: `ufw status verbose`.
- [ ] PostgreSQL, Redis y MinIO **no** publicados a Internet. Evidencia: `docker compose ps` sin puertos de esos servicios y `ss -tlnp` sin 5432, 6379 ni 9000 en interfaces públicas.
- [ ] DNS de `atylab.cl` (o el dominio definitivo) apuntando al VPS y certificado TLS válido. Evidencia: `infrastructure/monitoring/check.sh` con `TLS_HOST` definido.

## 2. Secretos y configuración

- [ ] `.env` generado en el servidor con valores aleatorios (no copiado de la demo ni de desarrollo), permisos `600`, fuera de Git.
- [ ] `NODE_ENV=production`, `COOKIE_SECURE=true`, `WEB_ORIGINS` con `https://`, `SWAGGER_ENABLED=false`, `TRUST_PROXY=true` detrás de Nginx.
- [ ] La API arranca sin errores de validación: en producción rechaza secretos cortos, de ejemplo o de baja entropía, credenciales de BD o Redis por defecto, cookies inseguras y orígenes sin https (`apps/api/src/config/env.ts`, pruebas en `env.spec.ts`).
- [ ] `BACKUP_PASSPHRASE` guardada fuera del servidor (gestor de contraseñas de ATYLAB) por dos personas.
- [ ] Contraseña temporal del superadministrador cambiada en el primer ingreso y `SEED_SUPERADMIN_PASSWORD` eliminada del `.env`.

## 3. Datos

- [ ] Base de producción separada de la demo (servidor, base y `.env` distintos). **Nunca** ejecutar `seed-demo.ts` ni `seed-demo-content.ts` en producción.
- [ ] Migraciones aplicadas con `docker compose run --rm migrate` y estado verificado (`prisma migrate status`).
- [ ] Datos maestros cargados por ATYLAB: datos legales, sucursales, servicios y precios, métodos y normas vigentes, equipos y calibraciones, competencias. Ver «Dependencias externas» en `DEVELOPMENT_STATUS.md`.

## 4. Usuarios y accesos

- [ ] Cada persona con su propia cuenta y el rol mínimo necesario; sin cuentas compartidas.
- [ ] MFA activo para superadministradores, dirección técnica y calidad.
- [ ] Usuarios de clientes creados sólo para clientes activos y vinculados a su organización.
- [ ] Revisión de la matriz de roles (`packages/permissions/src/roles.ts`) por la dirección técnica y calidad.

## 5. Respaldos y recuperación

- [ ] Respaldo diario cifrado programado (`docs/installation/BACKUP.md`) y copia externa (`offsite.sh`) a un almacenamiento S3 compatible que entregue ATYLAB.
- [ ] **Simulacro de restauración** en un servidor o base aparte siguiendo `RECOVERY.md`, con fecha y tiempo empleado. Sin simulacro exitoso no se sale a producción.
- [ ] Respaldo previo obligatorio antes de cada actualización (`DEPLOYMENT.md` §4).

## 6. Monitoreo

- [ ] `infrastructure/monitoring/check.sh` en el cron del host cada 5 minutos, con `ALERT_WEBHOOK_URL` hacia el canal que defina ATYLAB.
- [ ] Revisión semanal de la verificación de la cadena de la bitácora (Administración → Bitácora).
- [ ] Rotación de logs activa (json-file 5×20 MB por servicio).

## 7. Integraciones y firma

- [ ] La firma electrónica avanzada **no** se declara operativa hasta validar con el PSC acreditado los certificados de firmantes, la cadena y la CRL/OCSP en su ambiente de pruebas (`docs/security/SIGNATURES.md`).
- [ ] Correo transaccional (SMTP) configurado y probado, si ya está disponible.
- [ ] Facturación electrónica SII: no integrada; la emisión tributaria sigue en el sistema autorizado de ATYLAB.

## 8. Cumplimiento

- [ ] Evaluación de la Ley 21.719 de protección de datos personales con asesoría legal (bases de licitud, información a titulares, encargados de tratamiento).
- [ ] Validación del software para el alcance acreditado (ISO/IEC 17025 §7.11): cálculos con casos de referencia de ATYLAB, control de cambios y registro de versiones.

## 9. Dependencias y CI

- [ ] CI en verde en la versión a desplegar, incluida la auditoría de dependencias (`pnpm audit --prod --audit-level high`, bloqueante).
- [ ] Dependabot activo en el repositorio (`.github/dependabot.yml`) y PR de seguridad revisadas.
- [ ] Despliegue desde una etiqueta de versión (`git tag`), no desde una rama.
