# Manual de usuario (Fases 1 y 2)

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
