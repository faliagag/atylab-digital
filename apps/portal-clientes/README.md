# Portal de clientes

**Implementado en la Fase 8 dentro de `apps/web`** (rutas `/portal/*`, decisión 012 en `docs/architecture/ARCHITECTURE.md`). Esta carpeta se mantiene sólo como referencia; no contiene código.

- Usuarios de tipo `CLIENTE` con el rol externo **Cliente**, cada uno en la organización de un cliente registrado.
- La API rechaza a los usuarios `CLIENTE` en todos los endpoints internos; sólo admite `/api/v1/portal/*` (y autenticación), y cada consulta se filtra por el cliente de su organización.
- Ver `docs/user-manual/USER_MANUAL.md` (sección Portal de clientes) para el uso y el alta de usuarios.
