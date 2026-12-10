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

## Endpoints implementados (Fase 2)

| Método y ruta                                                                                      | Permiso                                          | Descripción                                                           |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| `GET /clients` · `GET /clients/:id` · `GET /clients/:id/history`                                   | `clientes:ver`                                   | Listado (`q,status,region`), ficha con contactos, historial comercial |
| `POST /clients` · `PATCH /clients/:id`                                                             | `clientes:crear` / `clientes:editar`             | RUT validado y único; crea la organización del cliente                |
| `POST /clients/:id/contacts` · `PATCH /clients/:id/contacts/:contactId`                            | `clientes:editar`                                | Contactos (uno principal)                                             |
| `GET/POST /suppliers` · `GET/PATCH /suppliers/:id`                                                 | `administracion:*`                               | Proveedores (sin datos bancarios en la respuesta)                     |
| `GET/PUT /suppliers/:id/bank-data`                                                                 | `administracion:administrar` global              | Datos bancarios cifrados; la lectura queda en bitácora                |
| `GET/POST /projects` · `GET/PATCH /projects/:id`                                                   | `obras:*`                                        | Obras (código `ATY-OB-AAAA-NNNN`)                                     |
| `GET/POST /service-catalog` · `GET/PATCH /service-catalog/:id` · `GET /service-catalog/categories` | `comercial:*`                                    | Catálogo con precio vigente                                           |
| `POST /service-catalog/:id/prices`                                                                 | `comercial:aprobar` global                       | Nuevo precio con fecha de vigencia (inmutable)                        |
| `GET/POST /quotations` · `GET/PATCH /quotations/:id`                                               | `comercial:ver/crear/editar`                     | Cotizaciones (`ATY-COT`); edición sólo en borrador                    |
| `POST /quotations/:id/send` · `/revise`                                                            | `comercial:editar`                               | Enviada · nueva versión con motivo                                    |
| `POST /quotations/:id/approve` · `/reject`                                                         | `comercial:aprobar`                              | Aceptación (no vencida) · rechazo con motivo                          |
| `POST /quotations/:id/cancel`                                                                      | `comercial:anular`                               | Anulación con motivo                                                  |
| `POST /quotations/:id/convert`                                                                     | `ordenes_trabajo:crear`                          | Crea OT pendiente de aprobación                                       |
| `GET/POST /work-orders` · `GET/PATCH /work-orders/:id`                                             | `ordenes_trabajo:*` (alcance aplicado)           | OT (`ATY-OT`); detalle incluye `allowedTransitions`                   |
| `POST /work-orders/:id/transition`                                                                 | según transición (`editar`, `aprobar`, `anular`) | `{ to, reason?, closeException?, version }`                           |
| `PATCH /work-orders/:id/items/:itemId`                                                             | `ordenes_trabajo:editar`                         | Avance de ítem                                                        |
| `GET/POST /finance/invoices` · `GET/PATCH /finance/invoices/:id`                                   | `finanzas:*` global                              | Documentos de cobro internos (`ATY-COB`)                              |
| `POST /finance/invoices/:id/issue` · `/cancel` · `/dte`                                            | `finanzas:aprobar` / `anular` / `editar` global  | Emitir · anular sin pagos · registrar folio DTE externo               |
| `GET/POST /finance/payments`                                                                       | `finanzas:ver/crear` global                      | Pagos y aplicación a documentos                                       |
| `GET /finance/receivables`                                                                         | `finanzas:ver` global                            | Cuentas por cobrar por antigüedad                                     |

Códigos de negocio frecuentes: `ESTADO_INVALIDO`, `TRANSICION_INVALIDA`, `MOTIVO_REQUERIDO`, `ITEMS_PENDIENTES`, `COTIZACION_VENCIDA`, `SERVICIO_SIN_PRECIO`, `APLICACION_EXCEDE_SALDO`, `APLICACION_EXCEDE_PAGO`, `TIENE_PAGOS`, `DTE_DUPLICADO`.

## Endpoints implementados (Fase 3)

| Método y ruta                                        | Permiso                             | Descripción                                                                 |
| ---------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------- |
| `GET /sample-types`                                  | `muestras:ver`                      | Tipos de muestra                                                            |
| `POST /sample-types` · `PATCH /sample-types/:id`     | `laboratorio:administrar` global    | Alta y edición                                                              |
| `GET /test-methods` · `GET /test-methods/:id`        | `ensayos:ver`                       | Métodos con versión vigente, borrador e historial                           |
| `POST /test-methods` · `PATCH /test-methods/:id`     | `ensayos:administrar` global        | Alta y edición de datos generales                                           |
| `POST /test-methods/preview`                         | `ensayos:ver`                       | Calcula una definición con valores de prueba (no guarda)                    |
| `POST /test-methods/:id/draft`                       | `ensayos:administrar` global        | Crea o actualiza el borrador (datos de entrada, fórmulas, redondeo)         |
| `POST /test-methods/:id/versions/:versionId/publish` | `ensayos:aprobar` global            | Publica; debe hacerlo alguien distinto del redactor                         |
| `GET /samples` · `GET /samples/:id`                  | `muestras:ver` (alcance aplicado)   | Muestras con ensayos y cadena de custodia                                   |
| `POST /samples`                                      | `muestras:crear`                    | Recepción contra OT (`ATY-M`), crea los ensayos solicitados                 |
| `POST /samples/:id/tests` · `/events`                | `muestras:editar`                   | Agregar ensayos · registrar traslado, almacenamiento o devolución           |
| `POST /samples/:id/discard` · `/cancel`              | `muestras:anular`                   | Descarte (sin ensayos abiertos) · anulación (sin resultados) con motivo     |
| `GET /test-runs` · `GET /test-runs/:id`              | `ensayos:ver` (alcance aplicado)    | Bandeja (`mine`, `status`, `sampleId`, `methodId`, `q`) y detalle con traza |
| `GET /test-runs/assignees`                           | `ensayos:editar`                    | Usuarios activos que pueden registrar resultados                            |
| `POST /test-runs/:id/assign`                         | `ensayos:editar`                    | Asignar responsable                                                         |
| `PUT /test-runs/:id/data`                            | `resultados:editar`                 | Guardar datos; `submit=true` calcula y registra para revisión               |
| `POST /test-runs/:id/approve` · `/reject`            | `resultados:aprobar`                | Aprobar · devolver con observaciones (el revisor no puede ser el ejecutor)  |
| `POST /test-runs/:id/cancel`                         | `ensayos:anular`                    | Anular con motivo (no aprobados)                                            |
| `POST /test-runs/:id/correct`                        | `ensayos:editar` global             | Crea un ensayo nuevo que reemplaza a uno aprobado                           |
| `GET /test-results`                                  | `resultados:ver` (alcance aplicado) | Resultados aprobados vigentes                                               |

Códigos de negocio de la Fase 3: `CALCULO_INVALIDO`, `DATO_DESCONOCIDO`, `DATO_INVALIDO`, `ENSAYOS_ABIERTOS`, `FECHA_FUTURA`, `ITEM_INVALIDO`, `OBSERVACION_REQUERIDA`, `OT_INVALIDA`, `RESPONSABLE_INVALIDO`, `TIENE_RESULTADOS`, `TIPO_INVALIDO`, `UBICACION_REQUERIDA`, `YA_CORREGIDO`.

Los endpoints de las fases siguientes (`/equipment`, `/reports`, `/signatures`, …) se documentan aquí al implementarse. No existen endpoints declarados sin lógica.
