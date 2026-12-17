# Modelo de datos

PostgreSQL 16 · Prisma 7 · esquema en [`prisma/schema.prisma`](../../prisma/schema.prisma).

## Convenciones

- Identificadores UUID; tablas y columnas en `snake_case`.
- Fechas `timestamptz` en UTC; presentación en `America/Santiago` (DD-MM-AAAA, 24 h).
- Montos (CLP) y mediciones en `DECIMAL(p,s)`; nunca `FLOAT` para resultados técnicos.
- `version INT` para concurrencia optimista en entidades editables.
- JSONB sólo para configuración dinámica justificada o instantáneas de auditoría. Los datos de negocio van en columnas.
- Datos aprobados no se modifican: se crea una nueva versión (métodos, fórmulas, resultados, documentos, informes).
- Roles de BD: `atylab_owner` (DDL/migraciones) y `atylab_app` (DML; sin UPDATE/DELETE/TRUNCATE en `audit_logs` y `login_events`).

## Fase 1 — implementado (migración `fase1_seguridad`)

| Tabla                                        | Propósito                                                                                                          | Notas                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| `organizations`                              | Entidad legal (LABORATORIO, CLIENTE, PROVEEDOR)                                                                    | Base del aislamiento por organización                          |
| `branches`                                   | Sucursales                                                                                                         | Alcance "sucursal"                                             |
| `users`                                      | Usuarios internos y de clientes                                                                                    | Argon2id, MFA cifrado AES-256-GCM, bloqueo temporal, `version` |
| `user_branches`                              | Usuario ↔ sucursal                                                                                                |                                                                |
| `roles` / `permissions` / `role_permissions` | RBAC con alcance por permiso                                                                                       | Roles de sistema protegidos                                    |
| `user_roles`                                 | Asignación múltiple, con quién asignó                                                                              |                                                                |
| `sessions`                                   | Sesiones con refresh token rotativo (hash SHA-256)                                                                 | Revocación inmediata                                           |
| `mfa_recovery_codes`                         | Códigos de recuperación (hash) de un solo uso                                                                      |                                                                |
| `login_events`                               | Accesos e intentos fallidos                                                                                        | **Inmutable** (trigger)                                        |
| `audit_logs`                                 | Bitácora: usuario, IP, módulo, acción, entidad, antes/después, motivo, resultado, correlación, `prev_hash`, `hash` | **Inmutable** + cadena SHA-256                                 |
| `system_settings`                            | Parámetros validados por esquema                                                                                   | Identidad visual                                               |

## Modelo objetivo por dominio (fases 2 a 9)

Entidades mínimas exigidas (sección 21), con la fase en que se crean. Cada fase agrega su migración, sus índices y sus pruebas.

| Dominio                                                        | Tablas                                                                                                                                                                                                                                                                                                                                                                           | Fase |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Organizaciones                                                 | `clients` (1:1 con `organizations`), `client_contacts`, `client_users`, `suppliers` (+ datos bancarios cifrados con acceso restringido)                                                                                                                                                                                                                                          | 2    |
| Comercial                                                      | `projects`, `service_catalog`, `service_prices`, `quotations` (versionadas), `quotation_items`, `contracts`, `work_orders` (folio `ATY-OT-AAAA-NNNN` por secuencia anual transaccional), `work_order_items`                                                                                                                                                                      | 2    |
| Finanzas                                                       | `invoices`, `invoice_items`, `payments`, `payment_allocations` (sin emisión de DTE hasta integrar proveedor autorizado)                                                                                                                                                                                                                                                          | 2    |
| Laboratorio                                                    | `samples`, `sample_types`, `sample_materials`, `sample_events` (inmutable), `sample_receipts`, `sample_conditions`, `sample_photos`, `sample_labels`, `sampling_records`                                                                                                                                                                                                         | 3    |
| Ensayos                                                        | `test_categories`, `tests`, `test_methods`, `test_method_versions`, `test_parameters`, `test_form_templates`, `test_form_fields`, `test_runs` (referencia la versión exacta del método y de la fórmula), `test_run_assignments`, `test_results`, `test_result_values` (DECIMAL + unidad), `test_calculations`, `test_calculation_versions`, `test_observations`, `test_raw_data` | 3    |
| Equipos                                                        | `equipment`, `equipment_categories`, `equipment_status_history`, `calibration_records`, `calibration_points`, `verification_records`, `maintenance_plans`, `maintenance_records`, `equipment_certificates`                                                                                                                                                                       | 4    |
| Personal                                                       | `personnel`, `competencies`, `competency_assessments`, `personnel_training`, `personnel_authorizations` (por método y vigencia), `authorization_scopes`                                                                                                                                                                                                                          | 4    |
| Documentos                                                     | `documents`, `document_versions` (SHA-256, archivo en MinIO), `document_templates`, `document_approvals`, `document_relationships`                                                                                                                                                                                                                                               | 5    |
| Firma                                                          | `digital_certificates` (sólo datos públicos: nunca claves privadas), `signature_events`, `signature_validation_evidence`, `certificate_status_checks`, `verification_records`                                                                                                                                                                                                    | 6    |
| Calidad                                                        | `quality_documents`, `quality_document_versions`, `nonconformities`, `root_cause_analyses`, `corrective_actions`, `complaints`, `risks`, `risk_assessments`, `quality_objectives`                                                                                                                                                                                                | 7    |
| Auditorías ISO (`audits`; la bitácora técnica es `audit_logs`) | `audit_programs`, `audits`, `audit_teams`, `audit_criteria`, `audit_checklists`, `audit_findings`, `audit_evidence`, `audit_reports`, `management_reviews`                                                                                                                                                                                                                       | 7    |
| Notificaciones                                                 | `notifications`, `notification_templates`, `notification_preferences`, `email_events`                                                                                                                                                                                                                                                                                            | 5    |

### Relaciones clave

```
organizations 1─* users, branches
clients 1─1 organizations ─* projects ─* work_orders ─* samples ─* test_runs ─* test_results
test_runs *─1 test_method_versions, *─1 test_calculation_versions, *─* equipment, *─1 personnel (autorizado y vigente)
reports *─* test_results (aprobados) ─1 document_versions ─* signature_events ─1 digital_certificates
```

## Fase 2 implementada

- Tablas: `document_sequences`, `clients`, `client_contacts`, `suppliers`, `projects`, `service_catalog`, `service_prices`, `quotations`, `quotation_versions`, `quotation_items`, `work_orders`, `work_order_items`, `work_order_status_history`, `invoices`, `invoice_items`, `payments`, `payment_allocations`.
- Montos en `DECIMAL(14,0)` (CLP), cantidades `DECIMAL(12,3)`, descuentos `DECIMAL(5,2)`, tasas `DECIMAL(5,4)`.
- Triggers: `service_prices` y `work_order_status_history` no admiten UPDATE/DELETE; `quotation_versions` no admite DELETE. CHECK de montos no negativos y fechas coherentes.
- `contracts` y `client_users` se difieren a las fases que los usan (portal de clientes, Fase 8).

## Fase 3 implementada

- Tablas: `sample_types`, `samples`, `sample_events`, `test_methods`, `test_method_versions`, `test_runs`, `test_results`.
- `test_method_versions.definition` y `test_runs.inputs`/`trace` usan JSONB: la estructura de datos y fórmulas varía por método y debe guardarse tal como se aplicó. Los resultados se guardan además como filas en `test_results` con `DECIMAL(24,10)`.
- Triggers: `sample_events` inmutable; `samples` y `test_runs` sin DELETE; versión de método publicada congelada; ensayo aprobado y sus resultados no modificables. CHECK de cantidad de muestra positiva y número de versión.
- Una corrección se enlaza con `test_runs.supersedes_id` (único): un ensayo aprobado tiene a lo sumo una corrección.

## Fase 4 implementada

- Tablas: `equipment`, `equipment_calibrations`, `equipment_verifications`, `equipment_maintenances`, `test_run_equipment`, `personnel_authorizations`, `personnel_trainings`. Fechas de calibración y vencimiento como `DATE` (día calendario de Chile).
- La aptitud del equipo no se almacena: se calcula desde el estado y la última calibración/verificación aprobada.
- Triggers: `equipment` sin DELETE; calibración modificable sólo en estado `REGISTRADA` y aprobada por una persona distinta de quien la registró; verificaciones, mantenimientos y formación inmutables; autorización revocada definitiva y datos de otorgamiento inalterables; `test_run_equipment` congelado cuando el ensayo está `APROBADO`.
- CHECK: intervalos positivos, vencimiento posterior a la calibración, vigencia posterior a la autorización, quien otorga distinto de quien recibe, horas de formación positivas. Índice único parcial: una autorización no revocada por persona y método.
- `test_run_equipment` guarda la calibración vigente y los vencimientos al registrar el ensayo, como evidencia para el informe.

## Fase 5 implementada

- Tablas: `stored_files`, `test_reports`, `test_report_runs`, `controlled_documents`, `document_versions`.
- `stored_files` es inmutable (UPDATE/DELETE bloqueados): guarda la clave en el almacenamiento, tipo, tamaño y SHA-256 del contenido.
- `test_reports`: código + revisión únicos; `supersedes_id` único enlaza una revisión con el informe que reemplaza. Trigger: emitido inmutable (sólo pasa a REEMPLAZADO o ANULADO), anulado/reemplazado final, quien emite distinto de quien preparó. CHECK: emitido exige archivo, huella y fecha. `test_report_runs` sólo cambia en borrador.
- `document_versions`: número único por documento, índice único parcial de una versión VIGENTE por documento, aprobador distinto del autor (CHECK), archivo y número inalterables, transiciones permitidas BORRADOR → VIGENTE/RECHAZADA y VIGENTE → OBSOLETA (trigger).

## Fase 6 implementada

- Tablas: `signature_trust_anchors`, `signer_certificates`, `report_signatures`. Sólo certificados públicos; nunca claves privadas.
- `signature_trust_anchors`: huella única; el certificado no cambia (trigger) y no se elimina; sólo se renombra o desactiva.
- `signer_certificates`: huella única; quien aprueba es distinto del titular (CHECK); certificado y titular inalterables; transiciones PENDIENTE → APROBADO/RECHAZADO y APROBADO → REVOCADO (trigger); no se elimina.
- `report_signatures`: secuencia única por informe; sólo se crea sobre un informe EMITIDO (trigger); archivo, huellas y firmante inalterables; sólo una validación NO_CONCLUYENTE puede actualizar su resultado; no se elimina. `checks` guarda el informe completo de validación.

## Fase 7 implementada

- Tablas: `nonconformities`, `nonconformity_reports`, `corrective_actions`, `complaints`, `risks`, `internal_audits`, `audit_findings`, `management_reviews`. Ninguna admite DELETE (trigger).
- CHECK: escala de riesgo 1 a 5; quien verifica una acción ≠ responsable; quien cierra una NC ≠ quien la registró; quien cierra una queja ≠ quien la trató; auditor líder ≠ responsable del área; quien aprueba la revisión ≠ quien la redactó; número de hallazgo > 0.
- Triggers: los registros en estado final (NC cerrada o anulada, acción eficaz, no eficaz o anulada, queja cerrada, auditoría cerrada o anulada, revisión aprobada) no se modifican; los hallazgos sólo se insertan con la auditoría en ejecución y luego son inalterables (salvo vincular su NC una vez); los informes afectados de una NC cerrada no cambian.

## Fase 8 implementada

- Tabla `service_requests` (solicitudes de servicio del portal): cliente, obra opcional, detalle, muestras estimadas (1 a 100.000, CHECK), fecha deseada, revisión y cotización vinculada.
- Triggers: no se elimina; cliente, autor, folio, título y detalle no cambian; en estado ACEPTADA, RECHAZADA o ANULADA no se modifica; la cotización vinculada debe ser del mismo cliente.
- El usuario cliente demo pertenece a la organización del cliente ficticio (semilla demo).

## Migraciones y semillas

- Crear migración (desarrollo): `pnpm db:migrate` (usa `DATABASE_MIGRATION_URL`).
- Aplicar en producción: `docker compose run --rm migrate` (migraciones + semilla estructural idempotente).
- La semilla estructural sincroniza el catálogo de permisos, crea los 14 roles base (sin sobrescribir ajustes posteriores), la organización, la casa matriz, el primer Superadministrador y la identidad visual.
