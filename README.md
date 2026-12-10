# ATYLAB DIGITAL

Plataforma empresarial de ATYLAB: LIMS, gestión administrativa y comercial, metrología, gestión documental, informes con firma electrónica avanzada y sistema de gestión de calidad ISO/IEC 17025, en un **monolito modular**.

> Estado: **Fase 1 (fundaciones) operativa**. Ver [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) y [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).

## Stack

| Capa            | Tecnología                                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend        | Next.js 16, React 19, TypeScript, Tailwind CSS 4, componentes estilo shadcn/ui (Radix), Lucide, React Hook Form + Zod, TanStack Query/Table, Recharts |
| Backend         | NestJS 12, REST `/api/v1`, Swagger/OpenAPI, DTO con class-validator, Prisma 7                                                                         |
| Base de datos   | PostgreSQL 16 (UUID, FK, índices, triggers de inmutabilidad)                                                                                          |
| Infraestructura | Docker Compose, Nginx, Redis, MinIO, respaldos cifrados                                                                                               |
| Monorepo        | pnpm workspaces + Turborepo                                                                                                                           |
| Pruebas         | Vitest (unitarias e integración con PostgreSQL real), Playwright (E2E)                                                                                |

## Estructura

```
apps/
  api/               API NestJS (módulos por dominio)
  web/               Frontend administrativo (app.atylab.cl)
  site/              Sitio público estático (www.atylab.cl) con acceso a la intranet
  portal-clientes/   Portal de clientes (Fase 8)
packages/
  permissions/       Catálogo de módulos, acciones, alcances, roles base y menú
  validation/        RUT chileno, política de contraseñas, formatos CL, esquemas Zod
prisma/              schema.prisma, migraciones y puntos de entrada de semillas
infrastructure/      docker/, nginx/, backup/, scripts/, monitoring/
docs/                arquitectura, base de datos, API, seguridad, calidad, instalación, manuales
```

## Desarrollo local

Requisitos: Node 22, pnpm 10, Docker (o PostgreSQL 16 + Redis 7 locales).

```bash
pnpm install
docker compose -f docker-compose.dev.yml up -d        # PostgreSQL, Redis, MinIO
cp apps/api/.env.example apps/api/.env                 # completar secretos locales
pnpm --filter "./packages/*" build
pnpm db:deploy && pnpm db:seed:demo                    # migraciones + datos de demostración
pnpm --filter @atylab/api dev                          # http://localhost:4000/api/docs
pnpm --filter @atylab/web dev                          # http://localhost:3000
```

Usuarios de demostración: `<rol>@demo.atylab.local` (contraseña `DEMO_PASSWORD`, por defecto `Demo#Atylab2026`). **Nunca** ejecutar la semilla demo en producción (se niega a hacerlo).

Contenido de demostración (clientes, cotizaciones, OT, cobros, método de ejemplo, muestras y ensayos ficticios marcados "(demo)"): con la API levantada, `SEED_ADMIN_PASSWORD=... pnpm demo:content`. Se carga a través de la API, respetando reglas, permisos y bitácora, y es idempotente.

## Pruebas

```bash
pnpm --filter "./packages/*" test          # unitarias de paquetes
pnpm --filter @atylab/api test             # unitarias API (TOTP, cripto, cadena de hash)
pnpm --filter @atylab/api test:e2e         # integración contra atylab_test (se recrea)
pnpm --filter @atylab/web test:e2e         # Playwright (requiere API + web levantadas)
```

## Documentación

- [Arquitectura](docs/architecture/ARCHITECTURE.md) · [Base de datos](docs/database/DATABASE.md) · [API](docs/api/API.md)
- [Seguridad](docs/security/SECURITY.md) · [Firma electrónica](docs/security/SIGNATURES.md) · [ISO/IEC 17025](docs/quality/ISO17025.md)
- [Despliegue](docs/installation/DEPLOYMENT.md) · [Respaldos](docs/installation/BACKUP.md) · [Recuperación](docs/installation/RECOVERY.md)
- [Manual de usuario](docs/user-manual/USER_MANUAL.md) · [Manual de administración](docs/user-manual/ADMIN_MANUAL.md)
- [Plan de desarrollo](DEVELOPMENT_PLAN.md) · [Estado](DEVELOPMENT_STATUS.md) · [Cambios](CHANGELOG.md)
