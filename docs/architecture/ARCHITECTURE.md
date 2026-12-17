# Arquitectura de ATYLAB DIGITAL

## 1. Diagnóstico del entorno (Fase 0, 10-12-2026)

| Elemento           | Resultado                                                                                                                                                                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repositorio        | `faliagag/atylab-digital` creado vacío. Sin código previo: desarrollo desde cero, nada que migrar ni sobrescribir.                                                                            |
| Node.js / pnpm     | Node 22.23 LTS, pnpm 10.28                                                                                                                                                                    |
| Docker             | Engine 29.9, Compose 5.7                                                                                                                                                                      |
| PostgreSQL / Redis | PostgreSQL 16.15, Redis 7.0 (entorno de desarrollo)                                                                                                                                           |
| Versiones elegidas | NestJS 12.6, Next.js 16.5, React 19.3, Prisma 7.10 (estable; la 8 está en RC), TypeScript 5.9 (la 7 nativa aún no es compatible con todo el ecosistema de decoradores), Tailwind 4.3, Zod 4.6 |

## 2. Estilo arquitectónico

**Monolito modular** desplegado como contenedores (sección 4 del requerimiento). Una sola API NestJS con módulos por dominio, una sola base PostgreSQL con esquema organizado por dominios, y aplicaciones frontend separadas que consumen la API.

```
            Internet
               │ 443 (TLS)
            ┌──▼───┐
            │Nginx │  límites de tasa, HSTS, enrutamiento por dominio
            └┬───┬─┘
   app.atylab.cl  api.atylab.cl  (clientes./verificar. en Fases 6 y 8)
     │       │
 ┌───▼──┐ ┌──▼───────────────────────────────┐
 │ web  │ │ api (NestJS)                      │
 │Next.js│ │ guards: tasa → CSRF → auth → RBAC│
 └──────┘ │ módulos: auth, users, roles,      │
          │ branches, audit, settings,        │
          │ dashboard, health, (…por fase)    │
          └──┬──────────┬─────────┬───────────┘
   red interna│ (sin salida a Internet)
        ┌─────▼───┐ ┌────▼───┐ ┌──▼────┐
        │PostgreSQL│ │ Redis  │ │ MinIO │  + worker BullMQ (Fase 5)
        └─────────┘ └────────┘ └───────┘
```

### Principios

1. **La seguridad se valida en el backend.** El frontend sólo oculta opciones; cada endpoint declara `@RequirePermission('modulo:accion', alcanceMinimo)`.
2. **Evidencia inalterable.** Bitácora encadenada con SHA-256 + triggers que bloquean UPDATE/DELETE/TRUNCATE + privilegios mínimos del rol de base de datos de la aplicación.
3. **Separación de privilegios.** `atylab_owner` (migraciones/infraestructura) ≠ `atylab_app` (aplicación) ≠ Superadministrador (aplicación). El Superadministrador no puede borrar bitácoras ni firmar.
4. **Versionamiento en lugar de sobrescritura** para todo dato técnico aprobado (métodos, fórmulas, resultados, informes) — se aplica desde la Fase 3.
5. **Sin integraciones simuladas.** FEA, facturación electrónica y correo se implementan como adaptadores; no se declaran operativos hasta validarse con credenciales reales.
6. **Datos de demostración separados.** `seed.ts` (estructural, producción) vs `seed-demo.ts` (se niega a correr con `NODE_ENV=production`).

## 3. Decisiones de arquitectura (ADR)

| N°  | Decisión                                                                                                      | Motivo                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 001 | Sesiones con cookie httpOnly + JWT de acceso corto (15 min) + refresh token opaco rotativo guardado como hash | Permite revocar sesiones de inmediato (la API verifica la sesión en BD en cada solicitud), detecta reutilización de tokens y evita exponer tokens a JavaScript.                                                                                                                                      |
| 002 | CSRF por _double-submit cookie_                                                                               | Cookies `SameSite=Lax` + encabezado `x-csrf-token` en métodos que modifican estado. Bearer exento.                                                                                                                                                                                                   |
| 003 | TOTP propio (RFC 6238) en lugar de librería externa                                                           | Control de seguridad crítico, ~60 líneas auditables, validado con vectores oficiales RFC.                                                                                                                                                                                                            |
| 004 | Argon2id (m=64 MiB, t=3)                                                                                      | Recomendación OWASP vigente; rehash automático si cambian parámetros.                                                                                                                                                                                                                                |
| 005 | Bitácora con cadena de hash + bloqueo consultivo `pg_advisory_xact_lock`                                      | Orden total y detección de alteración/eliminación incluso por quien tenga acceso a la BD.                                                                                                                                                                                                            |
| 006 | Alcances de permiso `propio / sucursal / global` + aislamiento por `organizationId` para clientes             | Cumple "módulo, acción y alcance" y la segregación estricta del portal.                                                                                                                                                                                                                              |
| 007 | Prisma 7 con `@prisma/adapter-pg`, esquema en `/prisma` de la raíz                                            | Requisito del repositorio; compartido por API y worker.                                                                                                                                                                                                                                              |
| 008 | Pruebas de API con Vitest + SWC                                                                               | NestJS 12 se distribuye como ESM; Jest no lo carga sin configuración experimental. Vitest es la herramienta de pruebas en todo el monorepo.                                                                                                                                                          |
| 009 | API y frontend en el mismo origen (`app.atylab.cl/api/v1`)                                                    | Cookies first-party y CSRF simple. `api.atylab.cl` queda para integraciones con Bearer.                                                                                                                                                                                                              |
| 010 | Componentes UI propios con Radix en `apps/web/src/components/ui`                                              | Mismo enfoque de shadcn/ui sin depender de su CLI; se moverán a `packages/ui` cuando el portal de clientes los necesite (Fase 8).                                                                                                                                                                    |
| 012 | Portal de clientes como sección `/portal` de `apps/web` (Fase 8), con su propia interfaz                      | Un solo despliegue, mismo origen y cookies first-party; reutiliza los componentes sin crear `packages/ui`. Los usuarios CLIENTE sólo llegan a `/portal` y la API los limita a `/api/v1/portal/*`. Si se requiere un dominio propio (`clientes.atylab.cl`), basta un proxy hacia la misma aplicación. |
| 011 | Control de concurrencia optimista (`version`)                                                                 | Evita sobrescrituras silenciosas en ediciones simultáneas (409 `CONFLICTO_VERSION`).                                                                                                                                                                                                                 |

## 4. Módulos de la API

| Módulo                                                                                        | Fase | Responsabilidad                                                               |
| --------------------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------------- |
| `auth`                                                                                        | 1    | Login, MFA, sesiones, cambio de clave, guards globales                        |
| `users`                                                                                       | 1    | CRUD, estados, roles, sucursales, restablecimientos, actividad                |
| `roles`                                                                                       | 1    | Roles y matriz de permisos con reglas anti-escalamiento                       |
| `branches`                                                                                    | 1    | Sucursales                                                                    |
| `audit`                                                                                       | 1    | Bitácora, verificación de integridad, registro de accesos                     |
| `settings`                                                                                    | 1    | Parámetros validados por esquema (identidad visual, datos de la organización) |
| `dashboard`                                                                                   | 1→9  | Indicadores con consultas reales, crece por fase                              |
| `health`                                                                                      | 1    | Healthcheck de BD y Redis                                                     |
| `clients`, `suppliers`, `projects`, `service-catalog`, `quotations`, `work-orders`, `finance` | 2    | Administración y comercial                                                    |
| `samples`, `tests`, `test-methods`, `test-runs`, `results`, motor `calculations`              | 3    | LIMS                                                                          |
| `equipment`, `calibrations`, `maintenance`, `personnel`, `competencies`                       | 4    | Metrología y personal                                                         |
| `documents`, `reports` + `pdf-engine` + worker                                                | 5    | Documental e informes                                                         |
| `signatures`, `verification` + `signature-engine`                                             | 6    | FEA y verificación pública                                                    |
| `quality`, `nonconformities`, `corrective-actions`, `risks`, `audits`, `management-reviews`   | 7    | ISO/IEC 17025                                                                 |
