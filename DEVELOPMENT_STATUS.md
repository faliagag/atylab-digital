# Estado del desarrollo

Última actualización: 10-12-2026 · Fase actual: **1 completada** → siguiente: **Fase 2**

## Fase 1 — Funcionalidades implementadas

- Monorepo pnpm + Turborepo; paquetes `@atylab/permissions` y `@atylab/validation`.
- Esquema Prisma (seguridad y organizaciones) + migración `20261210042358_fase1_seguridad` con triggers de inmutabilidad.
- API NestJS: autenticación con cookies seguras, CSRF, rate limiting, MFA TOTP con códigos de recuperación, sesiones rotativas, RBAC por módulo/acción/alcance, usuarios, roles, sucursales, configuración, bitácora con cadena SHA-256 y verificación, registro de accesos, dashboard con datos reales, healthcheck, Swagger.
- Web Next.js: login con MFA, cambio de clave obligatorio, layout con sidebar colapsable y menú filtrado por permisos, breadcrumbs, inicio con KPI y gráfico, usuarios (tabla con filtros/orden/paginación, creación, edición, roles, sucursales, acciones con motivo, actividad), matriz de permisos, bitácora, configuración, mi cuenta.
- Infraestructura: Dockerfiles, docker-compose (prod y dev), Nginx con TLS y límites, respaldo cifrado, restauración y prueba de restauración.
- Documentación: README, arquitectura, base de datos, API, seguridad, firmas (diseño), ISO 17025, despliegue, respaldos, recuperación, manuales.

## Pruebas ejecutadas (10-12-2026)

| Suite                                                                                                                                                                         | Resultado |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `@atylab/validation` (RUT, contraseñas, formatos)                                                                                                                             | 9/9 ✅    |
| `@atylab/permissions` (catálogo, roles base, evaluación)                                                                                                                      | 9/9 ✅    |
| API unitarias (TOTP vs RFC, AES-GCM, SHA-256, cadena de hash)                                                                                                                 | 10/10 ✅  |
| API integración con PostgreSQL (auth, bloqueo, MFA, refresh, CSRF, RBAC, anti-escalamiento, aislamiento cliente, concurrencia, bitácora inmutable, detección de manipulación) | 21/21 ✅  |
| Web E2E Playwright en Chrome (login inválido, flujo administrador, menú de laboratorista)                                                                                     | 3/3 ✅    |
| Respaldo cifrado + restauración en base nueva (triggers incluidos)                                                                                                            | ✅ manual |

## Errores / pendientes conocidos

- Construcción de imágenes Docker de `api` y `web` no verificada (el entorno de desarrollo no permite descargas dentro de `docker build`). Verificar en el VPS.
- Recuperación de contraseña autónoma por correo: pendiente de SMTP (Fase 5). Hoy la hace un administrador.
- `packages/ui`, `types`, `calculations`, `pdf-engine`, `signature-engine` se crean en las fases que los usan.

## Dependencias externas (insumos que debe entregar ATYLAB)

| Insumo                                                                                                                   | Fase                   |
| ------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| Logotipo oficial (SVG) y colores institucionales                                                                         | cualquier momento      |
| Datos legales de ATYLAB (razón social, RUT, dirección) y sucursales                                                      | 2                      |
| Catálogo de servicios con precios, condiciones comerciales y política de descuentos                                      | 2                      |
| Proveedor de facturación electrónica autorizado por el SII (si se integrará)                                             | 2/9                    |
| Métodos de ensayo, normas (con edición), fórmulas, tolerancias y criterios de decisión vigentes, con casos de referencia | 3                      |
| Inventario de equipos, certificados de calibración y matriz de competencias                                              | 4                      |
| Formato institucional de informe y plantillas documentales                                                               | 5                      |
| Servidor SMTP o servicio de correo transaccional                                                                         | 5                      |
| PSC acreditado, certificados de firmantes, documentación técnica y ambiente de pruebas                                   | 6                      |
| Almacenamiento externo S3 compatible para respaldos                                                                      | 10 (recomendado antes) |
| VPS, dominio `atylab.cl` y acceso DNS                                                                                    | 10                     |
