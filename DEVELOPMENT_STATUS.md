# Estado del desarrollo

Última actualización: 17-12-2026 · Fase actual: **10 completada** (desarrollo de las 10 fases terminado) → siguiente: **puesta en producción**, sujeta a los insumos de ATYLAB y a `docs/installation/GO_LIVE.md`

## Fase 10 — Endurecimiento y preparación para producción (implementado)

- **Dependencias**: vulnerabilidad alta de `effect` (ReDoS, transitiva de Prisma) corregida con un `override`; `pnpm audit --prod` sin hallazgos. La auditoría del CI pasa a ser **bloqueante**. Dependabot configurado para npm, GitHub Actions y Docker.
- **Configuración**: en producción la API rechaza secretos de ejemplo o de baja entropía, claves MFA triviales, credenciales de Redis por defecto y orígenes web sin https (además de lo ya validado en la Fase 1).
- **Rendimiento**: índices para las consultas mensuales de Reportes (recepción de muestras, revisión de ensayos, emisión de informes, fecha de factura, envío y decisión de cotizaciones). Migración `20261222120000_fase10_indices`.
- **Monitoreo**: `infrastructure/monitoring/check.sh` revisa salud de la API, disco, antigüedad del último respaldo y vencimiento TLS; alerta opcional por webhook.
- **Salida a producción**: lista de verificación `docs/installation/GO_LIVE.md` (servidor, secretos, datos separados de la demo, usuarios y MFA, simulacro de restauración, monitoreo, firma, Ley 21.719, CI).
- Lo que **no** se puede cerrar sin ATYLAB: VPS y dominio definitivos, almacenamiento externo de respaldos, PSC acreditado para la firma, SMTP, datos maestros y la validación de cálculos con sus casos de referencia.

## Fase 9 — Reportes e indicadores (implementado)

- **Reportes** (`/reportes`, permiso `reportes:ver`; exportar con `reportes:exportar`): tableros de Operación, Comercial, Finanzas y Calidad para un período (últimos 12 o 6 meses, año en curso, año anterior o personalizado, hasta 36 meses). Los meses se agrupan en hora de Chile.
- **Operación**: muestras recibidas, ensayos aprobados e informes emitidos por mes (filtrable por sucursal en la API); plazo de entrega recepción → emisión (mediana, percentil 90 y promedio, sólo revisión 0); carga actual de ensayos por estado; métodos más ejecutados.
- **Comercial**: cotizaciones enviadas, aprobadas y rechazadas, tasa de aprobación (sobre las decididas), monto aprobado por mes, clientes con mayor facturación y solicitudes del portal por estado.
- **Finanzas**: facturado (documentos emitidos) y recaudado (pagos) por mes, antigüedad de la deuda y mayores saldos (mismo cálculo que Finanzas).
- **Calidad**: no conformidades detectadas y cerradas por mes y por origen, acciones implementadas a tiempo y eficaces, quejas por mes y mediana de días al cierre.
- **Exportación CSV** de la serie mensual de cada tablero (separador «;», decimales con coma, UTF-8 con BOM para Excel); cada exportación queda en la bitácora.
- Cada gráfico tiene su tabla de datos («Ver tabla»). **No se muestran metas ni semáforos**: no hay criterios definidos por ATYLAB; se agregan cuando la dirección los fije.
- Los indicadores se calculan en línea sobre la base transaccional (sin almacén de datos). Si el volumen crece, se pueden materializar vistas mensuales sin cambiar la API.

## Fase 8 — Portal de clientes y solicitudes de servicio (implementado)

- Migración `20261221120000_fase8_portal`: solicitudes de servicio (folio `ATY-SOL`), protegidas en la base (no se eliminan, su contenido y cliente no cambian, las resueltas no se modifican, la cotización vinculada debe ser del mismo cliente).
- **Portal `/portal`** para usuarios de tipo cliente (rol **Cliente**), dentro de la misma aplicación web con su propia interfaz (decisión 012). Al ingresar, un usuario cliente va directo al portal; nunca a la intranet.
- **Aislamiento**: la API del portal (`/api/v1/portal/*`) obtiene el cliente desde la organización del usuario y filtra cada consulta por él; no acepta identificadores de cliente del navegador. Un cliente inactivo pierde el acceso.
- **Lo que ve el cliente**: resumen; cotizaciones enviadas (acepta o rechaza con motivo; queda su usuario como quien decidió); órdenes de trabajo con servicios, muestras y avance de cada ensayo (**sin datos ni resultados**: éstos sólo en el informe emitido); informes emitidos, reemplazados o anulados con descarga del **PDF oficial vigente** (el firmado, si existe; cada descarga queda en la bitácora); solicitudes de servicio; quejas.
- **Solicitudes de servicio**: el cliente las ingresa (servicio, detalle, obra, muestras estimadas, fecha deseada) y puede retirarlas mientras estén pendientes. En la intranet, **Solicitudes** es la bandeja: tomar para revisión, aceptar (opcionalmente vinculando la cotización emitida) o rechazar con motivo visible para el cliente. El rol Comercial puede ahora aceptar y rechazar solicitudes.
- **Quejas desde el portal**: llegan a Calidad → Quejas con canal «Portal de clientes» y el informe relacionado; el cliente ve el acuse y, al cierre, la respuesta.
- **Alta de usuarios cliente**: Usuarios y permisos → nuevo usuario de tipo cliente, organización del cliente y rol Cliente (contraseña temporal; debe cambiarla al ingresar).
- **Demo**: el usuario `cliente@demo.atylab.local` pertenece al cliente ficticio «Constructora Cordillera (demo) SpA», con su orden, informe, una cotización enviada y una solicitud de ejemplo.
- Pendiente: avisos por correo al cliente (requiere SMTP) y estado de cuenta / facturas en el portal (decidir con ATYLAB qué información financiera publicar).

## Fase 7 — Calidad ISO/IEC 17025 (implementado)

- Migración `20261220120000_fase7_calidad`: no conformidades, informes afectados, acciones correctivas, quejas, riesgos y oportunidades, auditorías internas con hallazgos y revisión por la dirección. Folios `ATY-NC`, `ATY-AC`, `ATY-QJ`, `ATY-RG`, `ATY-AUD`, `ATY-RD`. Nada se elimina; los estados finales (cerrada, anulada, eficaz, aprobada) quedan protegidos en la base.
- **No conformidades (§7.10, §8.7)**: origen, contención, informes afectados, evaluación del impacto, causa raíz y decisión de acción correctiva. La cierra **otra persona** y sólo con impacto evaluado, sin acciones abiertas y, si requiere acción, con causa raíz y al menos una acción **verificada como eficaz**.
- **Acciones correctivas**: responsable y plazo; la implementa el responsable y **otra persona** verifica su eficacia (eficaz / no eficaz). Vista de vencidas y de las propias.
- **Quejas (§7.9)**: reclamante, cliente e informe relacionados, acuse de recibo, investigación, decisión y respuesta. Desde una queja se abre su no conformidad. La cierra una persona distinta de quien la trató y sólo con acuse, decisión y respuesta.
- **Riesgos y oportunidades (§4.1, §8.5)**: categorías (imparcialidad, confidencialidad, técnico, operacional, legal), probabilidad × impacto en escala 1 a 5, nivel residual, dueño y fecha de revisión. No se fijan umbrales de aceptación: el color sólo muestra la magnitud relativa; los criterios los define el procedimiento del laboratorio.
- **Auditorías internas (§8.8)**: plan (alcance, criterios, auditor líder distinto del responsable del área), ejecución, hallazgos inalterables y cierre con conclusiones. Un hallazgo de tipo no conformidad abre automáticamente su registro.
- **Revisión por la dirección (§8.9)**: entradas, decisiones y participantes; la aprueba otra persona y al aprobarla se guarda una copia de los indicadores de calidad del momento.
- **Web**: Calidad ISO 17025 (indicadores, acciones por vencer, riesgos mayores, próximas auditorías, quejas y revisiones), No conformidades, Acciones correctivas, Riesgos y Auditorías.
- **Permisos**: el jefe de laboratorio registra y trata no conformidades; jefe y laboratorista ven y ejecutan sus propias acciones. En una instalación existente los roles base no se sobrescriben: agregar esos permisos desde Usuarios y permisos si se desean.
- **Pendiente de la Fase 7 original** (no incluido aquí, requiere insumos de ATYLAB): presupuestos de incertidumbre por método (§7.6), aseguramiento de la validez con cartas de control y ensayos de aptitud (§7.7) y evaluación de proveedores (§6.6).

## Fase 6 — Firma electrónica y portal de verificación (implementado)

- Migración `20261219120000_fase6_firma_verificacion`: autoridades de confianza, certificados de firmantes y firmas de informes.
- **La plataforma no firma ni guarda claves privadas.** El titular descarga el PDF oficial del informe emitido, lo firma fuera de la plataforma con su propio certificado (aplicación o dispositivo de su PSC) y sube el PDF firmado. Se rechaza todo archivo que contenga una clave privada.
- **Validador de firmas PAdES/CMS** propio (pkijs, sin servicios externos), que distingue: firma presente, integridad criptográfica, sin cambios posteriores a la firma, que el PDF firmado contenga sin alteraciones el informe emitido vigente, cadena de confianza hasta una autoridad registrada, vigencia, revocación por CRL (verificando la firma de la CRL) e identidad del firmante (certificado registrado y aprobado). Resultado: **VÁLIDA** sólo si todo es conforme; **INVÁLIDA** si algo falla (no se registra, queda en la bitácora); **NO CONCLUYENTE** si algo no se pudo verificar (p. ej. CRL no disponible): se guarda, no pasa a ser oficial y se puede revalidar.
- **Autoridades de confianza**: el administrador de firma registra los certificados públicos raíz o intermedios de los PSC (sólo certificados de CA). Sin autoridades registradas ninguna firma se declara válida.
- **Certificados de firmantes**: cada firmante registra su certificado público; lo aprueba otra persona y sólo si emana de una autoridad registrada. Rechazo y revocación con motivo.
- **Varias firmas por informe**, en secuencia: cada una se aplica sobre el último PDF con firma válida, que pasa a ser el documento oficial. Una firma validada no se modifica ni elimina (base de datos).
- **Portal público `/verificar`** (sin sesión, con límite de consultas): estado del informe (vigente, reemplazado, anulado), emisión, firmas y huella del PDF oficial. La comparación de una copia se hace calculando su SHA-256 en el navegador (el archivo no se envía). Mostrar el cliente y permitir descargar el PDF se configuran en **Configuración → Organización e informes** (desactivados por defecto).
- **QR y URL de verificación** en los informes emitidos desde esta versión (`PUBLIC_BASE_URL`, por defecto el primer `WEB_ORIGINS`). Los informes ya emitidos no cambian.
- **Web**: Firma electrónica (informes, mis certificados y aprobación, autoridades), panel de firmas en el detalle del informe (descargar para firmar, subir firmado, resultado de cada verificación, revalidar).
- **No hay ningún PSC integrado ni certificados reales cargados.** No se usó ninguna firma simulada en la demo. Pendiente con ATYLAB: elegir el PSC acreditado, cargar sus certificados de CA desde la fuente oficial y validar el flujo con un certificado real de prueba. Pendiente técnico: consulta OCSP y sellado de tiempo (TSA) cuando el PSC los entregue; firma remota integrada si el PSC ofrece API.

## Fase 5 — Informes de ensayo y gestión documental (implementado)

- Migración `20261218120000_fase5_informes_documentos`: archivos almacenados, informes de ensayo con sus ensayos, documentos controlados y sus versiones.
- **Almacenamiento de archivos** en un volumen dedicado (`appfiles`, `FILES_DIR`): cada archivo se escribe una vez con nombre aleatorio y su SHA-256 queda en la base; al descargarlo se verifica la huella (`INTEGRIDAD_ARCHIVO` si fue alterado). Incluido en el respaldo diario cifrado. El almacenamiento S3 compatible queda pendiente.
- **Validación de archivos subidos** por su contenido real (PDF, Word, Excel, PowerPoint, PNG, JPG; máx. 20 MB), no por la extensión declarada.
- **Informes de ensayo** (`ATY-INF-AAAA-NNNNN`): borrador con ensayos aprobados y vigentes de una OT → vista previa con marca BORRADOR → emisión por una persona distinta de quien lo preparó (servicio y base de datos), que genera el PDF definitivo y lo guarda con su huella → nueva revisión con motivo, que al emitirse deja el original como REEMPLAZADO → anulación con motivo. El emitido es inmutable en la base. Código de verificación impreso en el PDF (el portal público de verificación es de la Fase 6).
- **PDF del informe** (pdfkit, sin dependencias nativas): encabezado con los datos de la organización, cliente, obra, OT, muestras, método y referencia, ensayo, ejecutor y revisor, resultados informados con formato chileno, equipos con su certificado vigente, observaciones, quién preparó y emitió, declaración de pie configurable, número de página. Indica expresamente que se emite sin firma electrónica.
- **Gestión documental**: listado maestro (código, tipo, área, responsable, revisión periódica), versiones con archivo y descripción del cambio, aprobación por otra persona (la anterior pasa a obsoleta, una sola vigente por documento), rechazo y retiro con motivo, alerta de revisión vencida. La versión vigente la descarga todo el personal; las obsoletas requieren `documentos:descargar`; los borradores, su autor o quien aprueba. Toda descarga queda en la bitácora.
- **Configuración → Organización e informes**: datos del encabezado y declaración de pie (los informes emitidos no cambian).
- Contenido demo: un informe emitido y un procedimiento de ejemplo con su versión vigente (ficticios).
- Pendiente con fecha: envío de informes y cotizaciones por correo y recuperación de contraseña autónoma (requieren SMTP de ATYLAB); escaneo antivirus de archivos (ClamAV) al pasar a producción; plantilla visual oficial del informe (requiere el formato institucional de ATYLAB).

## Fase 4 — Equipos, calibraciones y competencias (implementado)

- Migración `20261217200000_fase4_equipos_competencias`: equipos, calibraciones, verificaciones intermedias, mantenimientos, equipos usados por ensayo, autorizaciones del personal por método y formación.
- Protecciones en la base de datos: los equipos no se eliminan (se dan de baja); una calibración sólo cambia mientras está registrada y la aprueba una persona distinta de quien la registró; verificaciones, mantenimientos y formación no se modifican ni eliminan; una autorización revocada es definitiva; nadie puede autorizarse a sí mismo; sólo una autorización no revocada por persona y método; los equipos de un ensayo aprobado quedan congelados.
- **Aptitud del equipo** (calculada, no almacenada): operativo + última calibración aprobada conforme y no vencida (si requiere calibración) + última verificación conforme y no vencida (si requiere verificación). Cada motivo de no aptitud se informa en español. Fechas en hora de Chile.
- **Calibraciones:** registro con certificado, laboratorio, fecha y vencimiento (calculado con el intervalo si se omite) → aprobación por otra persona o anulación con motivo. Una calibración o verificación no conforme deja el equipo fuera de servicio. Programa de vencimientos (calibración, verificación y mantenimiento) y bandeja de certificados por aprobar.
- **Competencias:** autorización por persona y método con evidencia, vigencia opcional, suspensión, reactivación (no la propia) y revocación con motivo; matriz personas × métodos; registro de formación.
- **Bloqueo en ensayos:** sólo se asigna y sólo registra resultados quien tiene autorización vigente para el método (configurable con `laboratorio.exigirAutorizacionPersonal`, activo por defecto); al registrar para revisión todos los equipos usados deben estar aptos (`EQUIPO_NO_APTO`) y se guarda la calibración vigente y sus vencimientos como evidencia para el informe.
- **Web:** Equipos (inventario con aptitud, filtros, ficha con calibraciones, verificaciones, mantenimientos y uso en ensayos), Calibraciones (por aprobar y vencimientos), Personal y competencias (personas, matriz, ficha con autorizaciones y formación), selector de equipos e indicador de autorización al asignar en el ensayo.
- Contenido demo: tres equipos ficticios (dos calibrados, uno sin calibración para mostrar "no apto"), autorización y formación del laboratorista demo. Los certificados son ficticios y llevan "DEMO" en su número.
- No se cargaron equipos ni certificados reales: ATYLAB debe entregar su inventario, certificados y matriz de competencias. Los criterios de aceptación los define el laboratorio.

## Fase 3 — Laboratorio: muestras, métodos y ensayos (implementado)

- Migración `20261210105418_fase3_laboratorio`: tipos de muestra, muestras, cadena de custodia, métodos de ensayo versionados, ensayos y resultados. Valores en `DECIMAL(24,10)`.
- Inmutabilidad en la base de datos: la custodia no admite UPDATE/DELETE; muestras y ensayos no se eliminan; una versión de método publicada queda congelada; un ensayo aprobado y sus resultados no se modifican.
- **Motor de cálculo** `@atylab/calculations`: intérprete de fórmulas propio (sin `eval`), aritmética decimal exacta (decimal.js, 34 dígitos), funciones permitidas acotadas, redondeo configurable y traza de cada resultado (fórmula, valor sin redondear, valor informado).
- **Métodos de ensayo:** borrador → vigente → obsoleta. Lo publica una persona distinta de quien lo redactó; publicar una versión nueva deja obsoleta la anterior y exige motivo de cambio. Previsualización del cálculo con valores de prueba.
- **Muestras:** recepción contra una OT aprobada o en ejecución, código `ATY-M-AAAA-NNNNN`, condición de recepción, ubicación, ensayos solicitados con la versión vigente del método; cadena de custodia (traslados, almacenamiento, devolución) inmutable; descarte y anulación con motivo.
- **Ensayos:** código `ATY-E-AAAA-NNNNN`, asignación a personal habilitado, registro parcial de datos, cálculo en el servidor, registro para revisión; el revisor no puede ser quien ejecutó; devolución con observaciones; aprobación; corrección de un aprobado mediante un ensayo nuevo que lo reemplaza (el original se conserva y sigue vigente hasta que se apruebe la corrección).
- **Resultados vigentes:** listado de resultados aprobados, base de los informes de la Fase 5.
- Mensajes de validación de la API traducidos al español.
- **Web:** Laboratorio (métodos y tipos de muestra con editor de datos/fórmulas), Muestras (recepción, ficha, custodia), Ensayos (bandejas "Mis ensayos", "Por revisar", "Todos", registro de datos, revisión), Resultados. Números con formato chileno (coma decimal).
- Diferido con fecha: control de equipos calibrados y competencias del personal al asignar (Fase 4); etiquetas de muestra e informes PDF (Fase 5). No se cargaron métodos reales: ATYLAB debe entregar sus métodos y fórmulas validadas.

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
- Diferido con fecha: PDF y envío por correo de cotizaciones (Fase 5, requiere motor PDF y SMTP). Módulo "Solicitudes" (solicitudes de servicio del cliente) se reubica en la Fase 8, junto al portal de clientes.

## Fase 1 — Funcionalidades implementadas

- Monorepo pnpm + Turborepo; paquetes `@atylab/permissions` y `@atylab/validation`.
- Esquema Prisma (seguridad y organizaciones) + migración `20261210042358_fase1_seguridad` con triggers de inmutabilidad.
- API NestJS: autenticación con cookies seguras, CSRF, rate limiting, MFA TOTP con códigos de recuperación, sesiones rotativas, RBAC por módulo/acción/alcance, usuarios, roles, sucursales, configuración, bitácora con cadena SHA-256 y verificación, registro de accesos, dashboard con datos reales, healthcheck, Swagger.
- Web Next.js: login con MFA, cambio de clave obligatorio, layout con sidebar colapsable y menú filtrado por permisos, breadcrumbs, inicio con KPI y gráfico, usuarios (tabla con filtros/orden/paginación, creación, edición, roles, sucursales, acciones con motivo, actividad), matriz de permisos, bitácora, configuración, mi cuenta.
- Infraestructura: Dockerfiles, docker-compose (prod y dev), Nginx con TLS y límites, respaldo cifrado, restauración y prueba de restauración.
- Documentación: README, arquitectura, base de datos, API, seguridad, firmas (diseño), ISO 17025, despliegue, respaldos, recuperación, manuales.

## Pruebas ejecutadas (17-12-2026, suite completa de la API: 112/112 integración, 48/48 unitarias)

| Suite                                                                                                                                                                                                                                                                                                                                   | Resultado    |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `@atylab/permissions` (catálogo, roles base, evaluación)                                                                                                                                                                                                                                                                                | 9/9 ✅       |
| `@atylab/validation` incluye formato decimal chileno                                                                                                                                                                                                                                                                                    | 13/13 ✅     |
| `@atylab/calculations` (fórmulas, precedencia, decimales exactos, redondeo, rechazo de código arbitrario)                                                                                                                                                                                                                               | 7/7 ✅       |
| API unitarias (TOTP, AES-GCM, cadena de hash, totales CLP/IVA, máquina de estados OT, antigüedad CxC, mensajes de validación, aptitud de equipos)                                                                                                                                                                                       | 27/27 ✅     |
| API integración con PostgreSQL (auth, bloqueo, MFA, refresh, CSRF, RBAC, anti-escalamiento, aislamiento cliente, concurrencia, bitácora inmutable, detección de manipulación)                                                                                                                                                           | 21/21 ✅     |
| API integración Fase 2 (folios, totales, autorizaciones, versiones, conversión, transiciones, cierre con excepción, alcance por sucursal, cobros, pagos, CxC, bitácora)                                                                                                                                                                 | 18/18 ✅     |
| API integración Fase 3 (tipos de muestra, validación de métodos, publicación por otra persona, custodia inmutable, alcance por sucursal, registro, revisión independiente, inmutabilidad del aprobado, corrección, resultados vigentes)                                                                                                 | 15/15 ✅     |
| API integración Fase 4 (inventario, aptitud, calibración aprobada por otra persona, no conformidad → fuera de servicio, verificaciones, mantenimiento, autorizaciones, bloqueo en ensayos, congelamiento, bitácora)                                                                                                                     | 13/13 ✅     |
| API integración Fase 5 (almacenamiento con huella, informes: emisión por otra persona, PDF, revisión, anulación, inmutabilidad; documentos: versiones, aprobación, descargas)                                                                                                                                                           | 9/9 ✅       |
| API integración Fase 6 (autoridades, certificados sin claves privadas, aprobación por otra persona, firma válida, alterada, de otra persona, sobre PDF no vigente, CRL caída → no concluyente → revalidación, protecciones en la base, portal público y configuración)                                                                  | 11/11 ✅     |
| API integración Fase 7 (cierre de NC por otra persona y con acción eficaz, verificación de eficacia independiente, queja → NC y cierre, riesgos, auditoría con hallazgo → NC e independencia del auditor, revisión aprobada por otra persona con indicadores, protecciones en la base)                                                  | 8/8 ✅       |
| API integración Fase 8 (portal sólo para clientes y viceversa, cliente inactivo, cotizaciones propias y aceptación, avance sin resultados, PDF oficial con bitácora, sin borradores, solicitudes: ingreso, aislamiento, revisión, aceptación con cotización del mismo cliente, retiro, protecciones en la base; quejas desde el portal) | 11/11 ✅     |
| API integración Fase 9 (permisos de ver y exportar, período por defecto y validaciones, NC por mes y origen, recaudación por fecha de pago, tasas sin metas, CSV con BOM y bitácora) + unitarias (meses, percentiles)                                                                                                                   | 6/6 + 2/2 ✅ |
| API unitarias del validador PAdES (válida, sin firma, alterada, cambios posteriores, otro documento, autoridad ajena, otro firmante, revocado, CRL caída o de otra autoridad, vencido, doble firma)                                                                                                                                     | 12/12 ✅     |
| Web E2E Playwright en Chrome (Fase 1, flujo comercial y flujo de laboratorio con 4 usuarios: redacta, publica, ejecuta, aprueba)                                                                                                                                                                                                        | 5/5 ✅       |
| Web E2E Fase 4 (encargado registra equipo y calibración, jefe aprueba, laboratorista usa el equipo en un ensayo) sobre base demo nueva                                                                                                                                                                                                  | 1/1 ✅       |
| Web E2E Fase 5 (informe y documento) y Fase 6 (pantallas de firma; portal público: estado y comparación local de la copia) sobre base demo nueva                                                                                                                                                                                        | 4/4 ✅       |
| Web E2E Fase 7 (queja → no conformidad con tratamiento; riesgos, acciones y auditoría con hallazgo → no conformidad) sobre base demo nueva                                                                                                                                                                                              | 2/2 ✅       |
| Web E2E Fase 8 (cliente: resumen, PDF, avance de la orden, acepta cotización, ingresa solicitud; laboratorio: bandeja de solicitudes) sobre base demo nueva                                                                                                                                                                             | 2/2 ✅       |
| Web E2E Fase 9 (gerencia: cuatro tableros, tabla de datos, exportación CSV) sobre base demo nueva                                                                                                                                                                                                                                       | 1/1 ✅       |
| API unitarias Fase 10 (validación de configuración de producción: secretos de ejemplo y de baja entropía, clave MFA trivial, Redis por defecto, orígenes sin https, cookies inseguras)                                                                                                                                                  | 7/7 ✅       |
| Respaldo cifrado + restauración en base nueva (triggers incluidos)                                                                                                                                                                                                                                                                      | ✅ manual    |

## Errores / pendientes conocidos

- Construcción de imágenes Docker de `api` y `web` no verificada (el entorno de desarrollo no permite descargas dentro de `docker build`). Verificar en el VPS.
- Recuperación de contraseña autónoma por correo: pendiente de SMTP (Fase 5). Hoy la hace un administrador.
- `packages/ui`, `types`, `pdf-engine`, `signature-engine` se crean en las fases que los usan.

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
