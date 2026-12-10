# API REST

- Base: `https://api.atylab.cl/api/v1` (integraciones, Bearer) y `https://app.atylab.cl/api/v1` (frontend, cookies).
- OpenAPI/Swagger: `/api/docs` (y `/api/docs/openapi.json`). Deshabilitado en producción salvo `SWAGGER_ENABLED=true`; Nginx lo bloquea desde Internet.
- Autenticación: cookie `atylab_at` (httpOnly) o `Authorization: Bearer <jwt>`. Métodos que modifican estado con cookies requieren `x-csrf-token` = cookie `atylab_csrf`.
- Paginación: `?page=1&pageSize=20` (máx. 100) → `{ data, meta: { page, pageSize, total, totalPages } }`. Orden: `?sort=campo:asc|desc` (lista blanca por endpoint). Búsqueda: `?q=`.
- Concurrencia: las ediciones envían `version`; si cambió, responde **409** `CONFLICTO_VERSION`.
- Correlación: encabezado `x-correlation-id` (se acepta o se genera) presente en respuestas, errores y bitácora.

## Formato de error

```json
{
  "statusCode": 422,
  "code": "CLAVE_NO_CUMPLE_POLITICA",
  "message": "La contraseña no cumple la política de seguridad",
  "details": ["Debe incluir un símbolo"],
  "correlationId": "…",
  "timestamp": "…",
  "path": "/api/v1/auth/change-password"
}
```

Códigos genéricos: `SOLICITUD_INVALIDA` (400), `NO_AUTENTICADO` (401), `ACCESO_DENEGADO` (403), `NO_ENCONTRADO` (404), `CONFLICTO`/`REGISTRO_DUPLICADO` (409), `REGLA_DE_NEGOCIO` (422), `DEMASIADAS_SOLICITUDES` (429).

## Endpoints implementados (Fase 1)

| Método y ruta                                                                    | Permiso                                           | Descripción                                                    |
| -------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------- |
| `POST /auth/login`                                                               | público (10/min)                                  | Inicia sesión; si hay MFA devuelve `{ mfaRequired, mfaToken }` |
| `POST /auth/mfa/verify`                                                          | público (10/min)                                  | Segundo factor (TOTP o código de recuperación)                 |
| `POST /auth/refresh`                                                             | cookie refresh                                    | Rota el refresh token; reutilización ⇒ revoca sesión           |
| `POST /auth/logout`                                                              | autenticado                                       | Cierra la sesión actual                                        |
| `GET /auth/me`                                                                   | autenticado                                       | Perfil, roles, permisos efectivos, sucursales                  |
| `POST /auth/change-password`                                                     | autenticado                                       | Cambia clave y cierra otras sesiones                           |
| `POST /auth/mfa/setup` · `/enable` · `/disable`                                  | autenticado                                       | Gestión de MFA propia                                          |
| `GET /auth/sessions` · `DELETE /auth/sessions/:id`                               | autenticado                                       | Sesiones propias                                               |
| `GET /users` · `GET /users/:id`                                                  | `usuarios:ver` (alcance aplicado)                 | Listado con filtros `q,status,type,roleId,branchId`            |
| `POST /users`                                                                    | `usuarios:crear` global                           | Crea y devuelve contraseña temporal (una vez)                  |
| `PATCH /users/:id`                                                               | `usuarios:editar`                                 | Edita datos (con `version`)                                    |
| `PUT /users/:id/roles` · `/branches`                                             | `usuarios:administrar` global                     | Asignaciones con reglas anti-escalamiento                      |
| `POST /users/:id/activate` · `/deactivate` · `/block` · `/unblock`               | según acción                                      | Requieren `reason`                                             |
| `POST /users/:id/reset-password` · `/reset-mfa` · `/revoke-sessions`             | `usuarios:administrar` global                     | Requieren `reason`                                             |
| `GET /users/:id/activity`                                                        | `usuarios:ver`                                    | Accesos, acciones y sesiones                                   |
| `GET /permissions`                                                               | `usuarios:ver`                                    | Catálogo de módulos/acciones/alcances                          |
| `GET/POST /roles` · `GET/PATCH/DELETE /roles/:id` · `PUT /roles/:id/permissions` | `usuarios:ver` / `usuarios:administrar`           | Roles y matriz de permisos                                     |
| `GET/POST /branches` · `PATCH /branches/:id`                                     | `configuracion:ver` / `configuracion:administrar` | Sucursales                                                     |
| `GET /settings/public`                                                           | público                                           | Identidad visual                                               |
| `GET /settings` · `PUT /settings/:key`                                           | `configuracion:ver` / `configuracion:editar`      | Parámetros validados por esquema                               |
| `GET /audit-logs` · `GET /audit-logs/verify`                                     | `bitacora:ver` global                             | Bitácora y verificación de integridad                          |
| `GET /login-events`                                                              | `bitacora:ver` global                             | Registro de accesos                                            |
| `GET /dashboard/summary`                                                         | `inicio:ver`                                      | Indicadores reales según permisos                              |
| `GET /health`                                                                    | público                                           | Estado de BD y Redis                                           |

Los endpoints de las fases siguientes (`/clients`, `/samples`, `/signatures`, …) se documentan aquí al implementarse. No existen endpoints declarados sin lógica.
