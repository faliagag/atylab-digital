# Demo en un solo dominio (atylab.aliagadev.cl)

La demo publica todo bajo un único dominio:

| Ruta                 | Contenido                                        |
| -------------------- | ------------------------------------------------ |
| `/`                  | Portada pública del laboratorio                  |
| `/login`, `/inicio`… | Intranet ATYLAB DIGITAL                          |
| `/portal`            | Portal de clientes (`cliente@demo.atylab.local`) |
| `/verificar`         | Verificación pública de informes                 |
| `/api/v1`            | API (mismo origen: cookies first-party y CSRF)   |

Usa su propia base de datos con **datos ficticios**. No es el ambiente productivo de ATYLAB.

## Requisitos

- VPS Ubuntu 24.04 con Docker Engine y Compose (mínimo 2 vCPU, 4 GB RAM, 40 GB disco).
- Registro DNS `A` de `atylab.aliagadev.cl` apuntando a la IP del VPS.
- Puertos 80 y 443 abiertos; ningún otro puerto publicado.

## Despliegue

```bash
# 1. Docker (si no está instalado)
curl -fsSL https://get.docker.com | sh

# 2. Código (repositorio privado: GitHub pide usuario y un token personal como clave)
git clone -b feature/demo https://github.com/faliagag/atylab-digital.git && cd atylab-digital

# 3. Secretos aleatorios en .env (muestra las claves de ingreso al terminar)
infrastructure/scripts/demo-init-env.sh su-correo@dominio.cl

# 4. Despliegue
infrastructure/scripts/demo-deploy.sh
```

El script construye las imágenes, aplica migraciones, obtiene el certificado TLS
(Let's Encrypt), levanta Nginx, crea los usuarios demo (`admin@demo.atylab.local` y
`<rol>@demo.atylab.local`, clave `DEMO_PASSWORD`) y carga el contenido de demostración.
Es repetible: para actualizar, `git pull` y volver a ejecutarlo.

La semilla demo sólo corre en `NODE_ENV=production` porque el override
`docker-compose.demo.yml` define `ALLOW_DEMO_SEED=true`; el despliegue productivo no lo usa.

## Variante: servidor con aaPanel

aaPanel ya usa los puertos 80/443 con su propio Nginx, así que la demo no levanta el Nginx
del proyecto: la web queda en `127.0.0.1:3010` (y la API en `127.0.0.1:4010`, sólo local).
La web reenvía `/api/v1` a la API por la red interna de Docker, así que basta un único proxy.

1. aaPanel → **App Store**: instalar **Docker** (incluye Docker Compose).
2. DNS: registro `A` de `atylab.aliagadev.cl` hacia la IP del servidor.
3. aaPanel → **Website → Add site** `atylab.aliagadev.cl` (sin PHP ni base de datos).
   - **SSL** → Let's Encrypt → emitir y activar **Force HTTPS**.
   - **Reverse proxy** → destino `http://127.0.0.1:3010`, enviando el host `$host`.
4. aaPanel → **Terminal** (como root):

```bash
cd /opt && git clone -b feature/demo https://github.com/faliagag/atylab-digital.git && cd atylab-digital
infrastructure/scripts/demo-init-env.sh su-correo@dominio.cl atylab.aliagadev.cl
infrastructure/scripts/demo-deploy.sh --aapanel
```
