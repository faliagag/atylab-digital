# Seguridad

## Controles implementados (Fase 1)

| Control                 | Implementación                                                                                                                                                                                          | Prueba                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Contraseñas             | Argon2id (64 MiB, t=3), política ≥12 caracteres con 4 clases, sin datos del correo, lista de claves comunes; rehash automático                                                                          | `password.test.ts`, e2e                             |
| Bloqueo por intentos    | `MAX_FAILED_LOGINS` (5) ⇒ bloqueo `LOCKOUT_MINUTES` (15); registrado en `login_events` y bitácora                                                                                                       | e2e                                                 |
| Enumeración de usuarios | Mismo mensaje y tiempo (hash ficticio) para usuario inexistente o clave errónea                                                                                                                         | e2e                                                 |
| MFA                     | TOTP RFC 6238, secreto cifrado AES-256-GCM, 10 códigos de recuperación hasheados de un uso                                                                                                              | unit + e2e                                          |
| Sesiones                | JWT 15 min + refresh opaco rotativo (hash); reutilización ⇒ revocación; revocación inmediata al bloquear/desactivar/cambiar clave                                                                       | e2e                                                 |
| Cookies                 | `httpOnly`, `Secure` (obligatorio en producción), `SameSite=Lax`, refresh limitado a `/api/v1/auth`                                                                                                     | —                                                   |
| CSRF                    | Double-submit cookie en métodos no seguros                                                                                                                                                              | e2e                                                 |
| XSS                     | React escapa salidas; `helmet` (CSP por defecto en API), cabeceras de seguridad en Next y Nginx                                                                                                         | —                                                   |
| Inyección SQL           | Prisma parametrizado; SQL crudo sólo con plantillas etiquetadas                                                                                                                                         | —                                                   |
| Validación              | DTO con `whitelist` + `forbidNonWhitelisted` (campos extra ⇒ 400); RUT módulo 11                                                                                                                        | e2e                                                 |
| Rate limiting           | Global 300/min/IP; login y MFA 10/min; Nginx 10/min en login                                                                                                                                            | —                                                   |
| RBAC                    | Guard global; permiso por módulo, acción y alcance; deny por defecto para usuarios CLIENTE                                                                                                              | e2e                                                 |
| Anti-escalamiento       | Nadie cambia sus propios roles; sólo Superadmin asigna Superadmin; no se otorgan permisos que el actor no posee; Superadmin inmutable; `firma:firmar` sólo alcance propio; siempre ≥1 Superadmin activo | e2e                                                 |
| Auditoría               | Bitácora con cadena SHA-256, triggers de inmutabilidad, privilegios mínimos de BD, registro de accesos denegados                                                                                        | e2e (incluye manipulación simulada en BD de prueba) |
| Secretos                | Variables de entorno; la API no arranca sin secretos o con valores por defecto en producción; `.env` y certificados excluidos de git                                                                    | —                                                   |
| Red                     | Sólo Nginx expone puertos; PostgreSQL, Redis y MinIO en red Docker interna                                                                                                                              | —                                                   |
| Respaldos               | Cifrados AES-256 (PBKDF2 200k), suma SHA-256, copia externa                                                                                                                                             | probado restaurando                                 |

## Separación de privilegios

- **Superadministrador (aplicación):** administra usuarios, roles y configuración. No puede borrar ni alterar bitácoras, ni firmar.
- **Administrador de infraestructura:** acceso al VPS, `atylab_owner` y respaldos. Sus cambios directos en la BD quedan delatados por la verificación de la cadena de la bitácora.
- **`atylab_app`:** rol de BD de la aplicación, sin DDL y sin UPDATE/DELETE/TRUNCATE sobre evidencias.

## Endurecimiento para producción (Fase 10)

- **Auditoría de dependencias bloqueante en CI**: `pnpm audit --prod --audit-level high` detiene el pipeline. La vulnerabilidad de `effect` (GHSA-7589-6fvf-x4pw, ReDoS, transitiva de Prisma) se corrige con un `override` en `pnpm-workspace.yaml`, a retirar cuando Prisma actualice la dependencia.
- **Dependabot** semanal para npm y mensual para GitHub Actions y las imágenes Docker (`.github/dependabot.yml`).
- **Validación de configuración en producción** (`apps/api/src/config/env.ts`): la API no arranca con `JWT_ACCESS_SECRET` corto, de ejemplo o de baja entropía, con `MFA_ENCRYPTION_KEY` trivial, con credenciales de BD o Redis por defecto, con cookies no seguras ni con orígenes web sin https.
- Cabeceras de seguridad con Helmet, sin `x-powered-by`, límite de 1 MB en JSON, CORS restringido a `WEB_ORIGINS`, Swagger apagado en producción y cierre ordenado (`enableShutdownHooks`).
- **Monitoreo** con `infrastructure/monitoring/check.sh` (salud, disco, respaldo reciente, vencimiento TLS) y alerta opcional por webhook.
- Lista de verificación de salida a producción: `docs/installation/GO_LIVE.md`.

## Pendientes por fase

- Escaneo antivirus de archivos subidos (ClamAV) y validación de tipo real (Fase 5).
- Recuperación de acceso autónoma por correo (requiere SMTP; Fase 5 con notificaciones). Hoy el restablecimiento lo hace un administrador.
- Evaluación de cumplimiento de la Ley 21.719 de protección de datos personales antes de la puesta en producción (asesoría legal).
