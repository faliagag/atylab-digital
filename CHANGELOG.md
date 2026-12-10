# Registro de cambios

## [0.3.0] — 10-12-2026 — Fase 3

### Agregado

- Motor de cálculo `@atylab/calculations` con fórmulas seguras, decimales exactos y traza.
- Tipos de muestra, métodos de ensayo versionados con aprobación por otra persona y previsualización del cálculo.
- Recepción de muestras contra OT, cadena de custodia inmutable, descarte y anulación.
- Ensayos: asignación, registro de datos, revisión independiente, devolución, aprobación y corrección trazable.
- Listado de resultados vigentes y pantallas web del laboratorio.
- Mensajes de validación de la API en español y formato decimal chileno en la web.

## [0.2.0] — 10-12-2026 — Fase 2

### Agregado

- Clientes y contactos, proveedores (datos bancarios cifrados), obras, catálogo de servicios con historial de precios.
- Cotizaciones versionadas con reglas de descuento y aprobación, conversión a orden de trabajo.
- Órdenes de trabajo con máquina de estados, historial inmutable, avance por ítem y cierre con excepción autorizada.
- Documentos de cobro internos, registro de folio DTE externo, pagos con aplicación y cuentas por cobrar por antigüedad.
- Pantallas web de los módulos anteriores y pruebas unitarias, de integración y E2E.

## [0.1.0] — 10-12-2026 — Fase 0 y Fase 1

### Agregado

- Arquitectura, modelo de datos, backlog, riesgos y plan (Fase 0).
- Plataforma base: autenticación con MFA, sesiones, RBAC con alcances, 14 roles base, usuarios, sucursales, configuración, bitácora inalterable con verificación de integridad, dashboard inicial, layout administrativo.
- Docker Compose, Nginx, respaldos cifrados y documentación de despliegue y recuperación.
