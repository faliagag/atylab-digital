# Manual de administración (Fase 1)

## Usuarios (Usuarios y permisos)

- **Crear:** "Nuevo usuario" → datos, roles y sucursales. El sistema muestra **una sola vez** una contraseña temporal; entréguela por un canal seguro.
- **Editar:** clic en la fila → pestaña Datos. Si otro administrador modificó el registro, el sistema avisa y pide recargar.
- **Roles y sucursales:** pestaña correspondiente (requiere permiso Administrar). Reglas: no puede cambiar sus propios roles; sólo un Superadministrador asigna ese rol; no puede otorgar permisos que usted no posee.
- **Acciones (menú ⋯):** restablecer contraseña, restablecer MFA, cerrar sesiones, bloquear/desbloquear, desactivar/reactivar. Todas exigen **motivo**, que queda en la bitácora. Bloquear o desactivar cierra las sesiones del usuario de inmediato.
- **Actividad:** accesos, acciones auditadas y sesiones activas del usuario.

## Roles y permisos

- Matriz **módulo × acción**; cada celda define el alcance: **P** propio, **S** sucursal, **G** global. Clic para cambiar; "Guardar permisos".
- Los 14 roles base no se eliminan; sus permisos sí se ajustan (salvo Superadministrador, inmutable). Puede crear roles adicionales y eliminarlos si no tienen usuarios.
- La firma de informes sólo puede otorgarse con alcance propio y nunca la tiene el Superadministrador.

## Bitácora de auditoría

- Pestañas **Acciones** (filtros por módulo, resultado y fechas; clic para ver valor anterior/nuevo y huella) y **Accesos**.
- **Verificar integridad** recalcula la cadena SHA-256 completa. Un resultado de alteración debe informarse de inmediato al Encargado de calidad y al administrador de infraestructura.

## Configuración

- **Sucursales:** crear, editar y desactivar.
- **Identidad visual:** colores institucionales de toda la plataforma.

## Primer Superadministrador

Se crea con la semilla de instalación (`SEED_SUPERADMIN_*`). Debe cambiar la clave y activar MFA en el primer ingreso. Mantenga al menos dos Superadministradores con MFA; el sistema impide desactivar o bloquear al último.
