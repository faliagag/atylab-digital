# Manual de usuario (Fases 1 a 3)

## Ingreso

1. Abra `https://app.atylab.cl` e ingrese su correo y contraseña.
2. Si tiene MFA activo, ingrese el código de 6 dígitos de su aplicación autenticadora (o un código de recuperación `XXXX-XXXX`).
3. En su primer ingreso, o tras un restablecimiento, el sistema le pedirá cambiar la contraseña (mínimo 12 caracteres con mayúscula, minúscula, número y símbolo).
4. Tras 5 intentos fallidos la cuenta se bloquea 15 minutos.

## Navegación

- El menú lateral muestra sólo los módulos que su perfil puede ver. Los módulos marcados "Fase N" aún no están habilitados.
- El botón inferior del menú lo contrae o expande. La ruta actual se muestra arriba (migas de pan).
- Fechas en formato DD-MM-AAAA y horas de 24 h, hora de Chile.

## Mi cuenta (menú de usuario, arriba a la derecha)

- **Perfil:** sus datos, roles y sucursales.
- **Seguridad:** cambiar contraseña (cierra sus otras sesiones) y activar MFA: escanee el QR, ingrese el código y **guarde los 10 códigos de recuperación**; no se vuelven a mostrar.
- **Sesiones:** vea dónde tiene sesiones abiertas y cierre las que no reconozca.

## Inicio

Indicadores calculados con datos reales, según sus permisos.

## Clientes y obras

- **Clientes → Nuevo cliente:** el RUT se valida y no puede repetirse. En la ficha agregue contactos (marque uno como principal) y revise el historial de cotizaciones, OT y cobros.
- **Obras → Nueva obra:** asocie la obra a un cliente; el código `ATY-OB-AAAA-NNNN` es automático.

## Cotizaciones (Comercial)

1. **Nueva cotización:** elija cliente, obra y contacto; agregue ítems del catálogo (toma el precio vigente) o fuera de catálogo.
2. Cambiar el precio del catálogo, usar ítems fuera de catálogo o descuentos sobre el máximo configurado requiere un perfil con aprobación comercial.
3. **Marcar como enviada** cuando la envíe al cliente. Luego registre **Aceptación** (con la referencia de la OC) o **Rechazo** (con motivo).
4. Para cambiar una cotización enviada use **Nueva versión**: las versiones anteriores quedan guardadas.
5. Una cotización aceptada se **convierte en OT**.

## Órdenes de trabajo

- Flujo: Borrador → Pendiente de aprobación → Aprobada → En ejecución → En revisión → Finalizada → Cerrada. Sólo se muestran los botones que su perfil puede ejecutar.
- Registre el avance de cada ítem. Para cerrar, todos los ítems deben estar completados o anulados; si no, un perfil con aprobación global puede cerrar con **excepción** indicando el motivo.

## Finanzas

- Los documentos de cobro son **internos**: no reemplazan la factura electrónica. Emita la factura en el SII o en su proveedor y registre aquí el **folio DTE**.
- Desde una OT aprobada use **Documento de cobro** para copiar sus ítems; luego **Emitir** con fechas de emisión y vencimiento.
- **Registrar pago:** indique monto, medio y referencia, y aplíquelo a los documentos pendientes (botón "Aplicar a los más antiguos"). Lo no aplicado queda como saldo a favor.
- **Cuentas por cobrar** muestra los saldos por cliente y antigüedad.

## Laboratorio: métodos y tipos de muestra

- En **Laboratorio → Tipos de muestra** registre los materiales que recibe (por ejemplo, probetas de hormigón) y sus requisitos de recepción.
- En **Métodos de ensayo** cree el método y luego **Nueva versión**: defina los datos que se registran (identificador, nombre, unidad, rango admisible) y los resultados calculados (fórmula, decimales, redondeo). Use **Calcular** para probar con valores de ejemplo. Las fórmulas usan punto decimal y las funciones indicadas en pantalla.
- La versión queda como **borrador** hasta que otra persona con permiso la **apruebe y publique**. Una versión publicada no se modifica: los cambios se hacen en una versión nueva, con motivo.

## Muestras

- **Recepcionar muestra:** elija la OT (aprobada o en ejecución), el tipo, la identificación del cliente, la cantidad, la condición de recepción y los ensayos solicitados. Se asigna el código ATY-M.
- En la ficha registre traslados, almacenamiento o devolución: forman la cadena de custodia y no se pueden borrar. Descarte o anule sólo con motivo.

## Ensayos y resultados

- **Ensayos → Mis ensayos** muestra lo asignado a usted. Ingrese los datos, marque los **equipos utilizados**, use **Guardar borrador** si debe continuar después y **Registrar para revisión** al terminar: el sistema calcula y guarda la traza del cálculo.
- **Por revisar** (revisor técnico): revise datos, fórmulas y valores sin redondear; **Aprobar** o **Devolver** con observaciones. Nadie puede aprobar un ensayo que ejecutó.
- Un ensayo aprobado no se edita. Si hay un error, el jefe de laboratorio usa **Registrar corrección**: se crea un ensayo nuevo y el original se conserva como evidencia.
- **Resultados** lista los resultados aprobados vigentes. Los números se muestran con coma decimal.
- Para registrar un ensayo debe tener una autorización vigente para ese método, y cada equipo marcado debe estar **Apto**. Si no lo está, el sistema indica el motivo (por ejemplo, calibración vencida).

## Equipos y calibraciones

- **Equipos** lista el inventario con su **aptitud**: un equipo es apto si está operativo y su última calibración aprobada (y verificación intermedia, si aplica) es conforme y no está vencida. La aptitud se calcula cada vez; no se edita a mano.
- En la ficha del equipo, el encargado registra **Calibración** (certificado, laboratorio, fecha y vencimiento; si deja vacío el vencimiento se calcula con el intervalo), **Verificación** y **Mantenimiento**. Una calibración queda **Por aprobar** hasta que otra persona la aprueba.
- Un resultado **No conforme** deja el equipo **Fuera de servicio**. Para volver a usarlo, use **Estado** con un motivo. Un equipo **dado de baja** no vuelve a usarse; su historial se conserva.
- **Calibraciones** muestra los certificados por aprobar y el programa de vencimientos (vencidos y próximos 30, 60, 90 días o 12 meses).

## Personal y competencias

- **Personal y competencias** lista al personal interno con sus métodos autorizados y una **matriz** personas × métodos (✓ vigente, S suspendida, V vencida).
- En la ficha de una persona, el jefe de laboratorio usa **Autorizar método** indicando la evidencia de competencia y, si corresponde, una vigencia. Nadie puede autorizarse a sí mismo. Las autorizaciones se pueden suspender, reactivar o revocar (definitivo), siempre con motivo.
- **Registrar formación** deja constancia de cursos e inducciones.

## Informes de ensayo

- **Informes → Nuevo informe**: elija la orden de trabajo, escriba el asunto y marque los ensayos aprobados que incluye. Queda en **borrador**; use **Vista previa** para revisar el PDF (lleva la marca BORRADOR).
- **Emitir** lo hace una persona con permiso de aprobación distinta de quien lo preparó. Se genera el PDF definitivo con su huella SHA-256 y su código de verificación. Un informe emitido no se modifica.
- Para corregir un informe emitido use **Nueva revisión** con el motivo: se crea un borrador con los mismos ensayos; al emitirlo, el informe anterior queda **Reemplazado** y el nuevo indica a cuál reemplaza.
- Cada informe emitido lleva un **código de verificación** y un **código QR** que lleva al portal público de verificación.
- Los datos del encabezado y la declaración del pie se configuran en **Configuración → Organización e informes**.

## Firma electrónica

- La plataforma **nunca firma por usted ni le pide su clave privada**. Usted firma con su propio certificado de firma electrónica avanzada, en la aplicación o dispositivo de su proveedor.
- Primera vez: en **Firma electrónica → Certificados** registre su **certificado público** (.cer, .crt o .pem; no el .pfx/.p12). Otra persona lo aprueba; sólo se aprueban certificados de una autoridad registrada en **Autoridades**.
- Para firmar: abra el informe emitido, use **PDF para firmar**, fírmelo sin modificarlo y súbalo con **Subir PDF firmado**. La plataforma muestra cada verificación (integridad, cadena de confianza, vigencia, revocación, firmante):
  - **Firma válida**: el PDF firmado pasa a ser el documento oficial. Otra persona puede agregar su firma sobre él.
  - **Firma inválida**: no se registra; corrija lo indicado (p. ej. firmó otro archivo o con otro certificado).
  - **Validación no concluyente**: algo no se pudo comprobar (p. ej. la lista de revocación del proveedor no respondió). Use **Revalidar** más tarde.

## Verificación pública

- Cualquier persona entra a **/verificar** (o escanea el QR del informe) e ingresa el código. Ve si el informe está vigente, reemplazado o anulado, quién lo emitió, sus firmas y la huella del PDF oficial.
- Puede **comparar su copia**: la huella se calcula en su navegador, sin enviar el archivo.
- En **Configuración → Organización e informes** se decide si el portal muestra el cliente y si permite descargar el PDF (ambos desactivados por defecto).

## Reportes e indicadores

- Menú _Reportes_ (gerencia, jefatura de laboratorio y calidad). Elija el período arriba y la pestaña: _Operación_, _Comercial_, _Finanzas_ o _Calidad_.
- Cada gráfico tiene _Ver tabla_ con los valores exactos. _Exportar CSV_ descarga la serie mensual de la pestaña abierta (se abre en Excel) y queda registrado en la bitácora.
- El plazo de entrega se mide desde la recepción de la primera muestra hasta la emisión del informe original.

## Portal de clientes

- **Alta**: en _Usuarios y permisos_ cree un usuario de tipo cliente, elija la organización del cliente y el rol _Cliente_. Recibirá una contraseña temporal que debe cambiar al ingresar.
- El cliente ingresa por la misma página de inicio de sesión y llega a su portal: _Inicio_, _Cotizaciones_ (aceptar o rechazar), _Órdenes de trabajo_ (servicios, muestras y avance de ensayos, sin resultados), _Informes_ (descarga del PDF oficial vigente y código de verificación), _Solicitudes_ y _Quejas_.
- **Solicitudes** (intranet, menú Comercial): bandeja de lo que piden los clientes. _Tomar para revisión_, luego _Aceptar_ (puede vincular la cotización que creó en Comercial y escribir una respuesta) o _Rechazar_ con motivo. El cliente ve el estado y la respuesta.
- Las quejas que ingresa el cliente llegan a _Calidad → Quejas_.

## Calidad ISO/IEC 17025

- **Calidad ISO 17025** muestra los indicadores (no conformidades, acciones, quejas, riesgos), las acciones que vencen en 15 días y las próximas auditorías. Pestañas **Quejas** y **Revisión por la dirección**.
- **Quejas**: _Registrar queja_, luego en su ficha complete acuse de recibo, investigación, decisión y respuesta (_Guardar tratamiento_). _Abrir no conformidad_ crea la NC vinculada. La cierra una persona distinta de quien la trató.
- **No conformidades**: _Nueva no conformidad_ con origen, descripción, contención e informes afectados. En la ficha: _Tratamiento_ (impacto, causa raíz, si requiere acción correctiva), _Acción correctiva_ (responsable y plazo), _Cerrar_ (otra persona; la ficha indica qué falta) y _Anular_ (sólo registros erróneos).
- **Acciones correctivas**: el responsable pulsa _Implementar_ y describe la evidencia; otra persona pulsa _Verificar eficacia_.
- **Riesgos**: matriz de riesgos y oportunidades con probabilidad e impacto de 1 a 5; el nivel es el producto. Los criterios de aceptación los fija su procedimiento.
- **Auditorías**: _Planificar auditoría_ (el auditor líder no puede ser el responsable del área), _Iniciar_, registrar cada _Hallazgo_ (una no conformidad abre su registro) y _Cerrar auditoría_ con conclusiones.
- **Revisión por la dirección**: redacte entradas y decisiones; la aprueba otra persona y se guardan los indicadores de ese momento.

## Gestión documental

- **Gestión documental** es el listado maestro de documentos controlados. Registre el documento (código, tipo, área, responsable y cada cuántos meses se revisa) y suba su **Nueva versión** con la descripción del cambio.
- Otra persona con permiso de aprobación revisa y **Aprueba** (indicando desde cuándo rige) o **Rechaza** con motivo. Al aprobarse, la versión anterior queda **Obsoleta**.
- Todo el personal puede descargar la **versión vigente**. Cada descarga queda registrada en la bitácora.
