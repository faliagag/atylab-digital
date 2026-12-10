# Plan de desarrollo

## Plan por fases

| Fase | Entregable                                                                                                                   | Rama                     | Estado                    |
| ---- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------- |
| 0    | Diagnóstico, arquitectura, modelo de datos, backlog, riesgos                                                                 | `feature/foundations`    | ✅                        |
| 1    | Plataforma base: monorepo, Docker, NestJS, Next.js, Prisma, autenticación, MFA, RBAC, bitácora, layout                       | `feature/foundations`    | ✅                        |
| 2    | Clientes, proveedores, obras, catálogo de servicios, cotizaciones, órdenes de trabajo, finanzas básicas                      | `feature/administracion` | Siguiente                 |
| 3    | Muestras, trazabilidad, ensayos, métodos versionados, formularios dinámicos, motor de cálculo, revisión técnica              | `feature/lims`           |                           |
| 4    | Equipos, calibraciones, verificaciones, mantenimiento, competencias y autorizaciones                                         | `feature/equipment`      |                           |
| 5    | Repositorio documental, plantillas, PDF (Puppeteer), worker BullMQ, notificaciones por correo                                | `feature/reports`        |                           |
| 6    | FEA (adaptador PSC), PAdES, OCSP/CRL, TSA, QR, portal `verificar.atylab.cl`                                                  | `feature/signature`      | Requiere insumos externos |
| 7    | Calidad ISO 17025: riesgos, imparcialidad, NC, acciones correctivas, reclamos, auditorías, revisión por la dirección, matriz | `feature/quality`        |                           |
| 8    | Portal de clientes                                                                                                           | `feature/client-portal`  |                           |
| 9    | Dashboard gerencial, reportes y exportaciones                                                                                | `feature/dashboard`      |                           |
| 10   | Pruebas completas, seguridad, rendimiento, restauración, capacitación, migración, despliegue                                 | `release/1.0`            |                           |

## Backlog priorizado (próximas fases)

**P1 — Fase 2**

1. Clientes (RUT validado, contactos múltiples, historial comercial) con organización asociada.
2. Obras y proyectos vinculados a cliente, mandante y contratista.
3. Catálogo de servicios con precios vigentes (DECIMAL, CLP) e historial de precios.
4. Cotizaciones versionadas: ítems, descuentos autorizados por permiso, IVA, vigencia, aprobación/rechazo, conversión en OT.
5. Órdenes de trabajo con folio `ATY-OT-AAAA-NNNN` (secuencia transaccional), estados y regla de cierre con excepción autorizada.
6. Proveedores con datos bancarios cifrados y acceso restringido.
7. Facturas internas, pagos, asignaciones y cuentas por cobrar (sin emitir DTE).

**P1 — Fase 3** motor de cálculo seguro (parser de expresiones propio, sin `eval`), formularios dinámicos, trazabilidad inmutable de muestras, revisión independiente.

**P2** Fases 4–5. **P3** Fases 6–9 en paralelo con la obtención de insumos externos.

## Riesgos técnicos

| Riesgo                                                                     | Impacto                                    | Mitigación                                                                                                        |
| -------------------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Integración FEA depende del PSC y del tipo de certificado de cada firmante | Alto: bloquea emisión de informes firmados | Adaptador desacoplado; obtener temprano documentación y ambiente de pruebas del PSC (ver SIGNATURES.md)           |
| Métodos, fórmulas y criterios reales del laboratorio no disponibles        | Alto: no se pueden inventar                | Catálogo configurable sin código; se cargan con la jefatura de laboratorio y se validan con pruebas de referencia |
| Facturación electrónica                                                    | Medio                                      | Sólo prefacturación interna hasta contratar proveedor autorizado por el SII                                       |
| Ecosistema reciente (NestJS 12 ESM, Prisma 7, Next 16)                     | Medio                                      | Versiones fijadas, pruebas automatizadas, actualización controlada                                                |
| VPS único                                                                  | Medio                                      | Respaldos externos cifrados, prueba semanal de restauración, procedimiento DR documentado                         |
| Protección de datos personales (Ley 21.719)                                | Medio                                      | Revisión legal previa a producción; minimización y control de acceso                                              |
| Alcance muy amplio                                                         | Alto                                       | Entrega incremental por fases con criterios de aceptación verificables                                            |

## Estándares de desarrollo

- TypeScript estricto; módulos por dominio; nombres de dominio en español en UI y mensajes, código en inglés.
- Toda operación que modifica datos: validación DTO, permiso explícito, transacción y registro en bitácora.
- Sin `TODO` en funciones críticas; sin datos simulados en producción.
- Ramas `feature/*`, PR revisado, commits descriptivos; nunca secretos ni datos reales en git.
- Cada fase actualiza DEVELOPMENT_STATUS.md, CHANGELOG.md y la documentación del módulo.
