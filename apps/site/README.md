# Sitio público www.atylab.cl

Landing estática (Next.js `output: 'export'`) con acceso a la intranet ATYLAB DIGITAL
(`app.atylab.cl/login`) y al correo corporativo. No tiene servidor ni datos de usuarios.

- Desarrollo: `pnpm --filter @atylab/site dev` (puerto 3100).
- Producción: `pnpm --filter @atylab/site build` genera `apps/site/out/`, que Nginx sirve
  para `www.atylab.cl` (ver `infrastructure/nginx/conf.d/atylab.conf`).
- Variables de compilación: `NEXT_PUBLIC_INTRANET_URL` (por defecto `https://app.atylab.cl`)
  y `NEXT_PUBLIC_WEBMAIL_URL`.

Los textos, teléfonos y acreditaciones provienen del sitio vigente de ATYLAB y deben ser
validados por ATYLAB antes de publicar. **Antes de apuntar `www` al VPS**, confirmar la
dirección del webmail: hoy está en `www.atylab.cl/webmail`, en el hosting actual.
