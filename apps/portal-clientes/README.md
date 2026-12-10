# Portal de clientes (clientes.atylab.cl)

Aplicación independiente conectada a la API central. Se construye en la **Fase 8**.

Ya preparado en la Fase 1:

- Tipo de usuario `CLIENTE`, rol base externo **Cliente** con alcance `propio`.
- La API rechaza por defecto a usuarios `CLIENTE` en todos los endpoints internos; sólo los endpoints marcados con `@AllowClientUsers()` los admiten (prueba de integración incluida).
- Cada usuario cliente pertenece a una `Organization` de tipo `CLIENTE`, base del aislamiento por organización.
