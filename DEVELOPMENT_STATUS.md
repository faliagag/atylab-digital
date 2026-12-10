# Estado del desarrollo

Última actualización: 10-12-2026 · Fase actual: **2 completada** → siguiente: **Fase 3 (laboratorio: muestras y ensayos)**

## Fase 2 — Administración y comercial (implementado)

- Migraciones `20261210102310_fase2_administracion_comercial` y `20261210102322_fase2_inmutabilidad` (precios y historial de estados de OT inmutables, versiones de cotización no eliminables, CHECK de montos y fechas).
- Folios correlativos anuales transaccionales: `ATY-COT`, `ATY-OT`, `ATY-OB`, `ATY-COB` (`document_sequences`, sin duplicados bajo concurrencia).
- **Clientes:** RUT validado y único, organización asociada (base del aislamiento del portal), contactos, historial comercial y de cambios.
- **Proveedores:** ficha y datos bancarios cifrados AES-256-GCM; ver/registrar requiere `administracion:administrar` global y queda auditado.
- **Obras:** código automático, mandante, constructora, responsable, cotizaciones y OT relacionadas.
- **Catálogo de servicios:** historial de precios con fecha de vigencia (nuevo precio requiere `comercial:aprobar`); la norma/método la ingresa el laboratorio.
- **Cotizaciones:** versionadas (las anteriores no cambian), totales con aritmética decimal (CLP entero, IVA 19 % o exenta), reglas de autorización (precio distinto al catálogo, ítems fuera de catálogo, descuento sobre `comercial.descuentoMaximoSinAprobacion`, por defecto 10 %), envío, aceptación (bloqueada si está vencida), rechazo, anulación con motivo y conversión a OT.
- **Órdenes de trabajo:** creación manual o desde cotización, máquina de estados con permiso por transición, historial inmutable, avance por ítem, cierre bloqueado con ítems pendientes salvo excepción con aprobación global y motivo; visibilidad por alcance (global, sucursal, propio).
- **Finanzas:** documentos de cobro internos (no DTE) desde OT o manuales, emisión, anulación sin pagos, registro del folio DTE emitido externamente (sin duplicados), pagos con aplicación a documentos y saldo a favor, cuentas por cobrar por antigüedad.
- **Web:** pantallas de Administración (proveedores), Comercial (cotizaciones y catálogo), Clientes, Obras, Órdenes de trabajo y Finanzas con tablas paginadas, filtros, fichas, diálogos con motivo y acciones visibles sólo con permiso.
- Diferido con fecha: PDF y envío por correo de cotizaciones (Fase 5, requiere motor PDF y SMTP). Módulo "Solicitudes" se reubica en Fase 3 junto con la recepción de muestras.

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
| `@atylab/validation` (RUT, contraseñas, formatos)                                                                                                                             | 12/12 ✅  |
| `@atylab/permissions` (catálogo, roles base, evaluación)                                                                                                                      | 9/9 ✅    |
| API unitarias (TOTP, AES-GCM, cadena de hash, totales CLP/IVA, máquina de estados OT, antigüedad CxC)                                                                         | 20/20 ✅  |
| API integración con PostgreSQL (auth, bloqueo, MFA, refresh, CSRF, RBAC, anti-escalamiento, aislamiento cliente, concurrencia, bitácora inmutable, detección de manipulación) | 21/21 ✅  |
| API integración Fase 2 (folios, totales, autorizaciones, versiones, conversión, transiciones, cierre con excepción, alcance por sucursal, cobros, pagos, CxC, bitácora)       | 18/18 ✅  |
| Web E2E Playwright en Chrome (Fase 1 + flujo cliente → cotización → OT → cobro → pago)                                                                                        | 4/4 ✅    |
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
