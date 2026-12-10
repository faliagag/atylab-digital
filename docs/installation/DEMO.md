# Demo en un solo dominio (atylab.aliagadev.cl)

La demo publica todo bajo un único dominio:

| Ruta                 | Contenido                                        |
| -------------------- | ------------------------------------------------ |
| `/`                  | Portada pública del laboratorio                  |
| `/login`, `/inicio`… | Intranet ATYLAB DIGITAL                          |
| `/api/v1`            | API (mismo origen: cookies first-party y CSRF)   |

Usa su propia base de datos con **datos ficticios**. No es el ambiente productivo de ATYLAB.

## Requisitos

- VPS Ubuntu 24.04 con Docker Engine y Compose (mínimo 2 vCPU, 4 GB RAM, 40 GB disco).
- Registro DNS `A` de `atylab.aliagadev.cl` apuntando a la IP del VPS.
- Puertos 80 y 443 abiertos; ningún otro puerto publicado.

## Despliegue

```bash
git clone https://github.com/faliagag/atylab-digital.git && cd atylab-digital
cp .env.demo.example .env   # completar secretos, LETSENCRYPT_EMAIL y DEMO_PASSWORD
infrastructure/scripts/demo-deploy.sh
```

El script construye las imágenes, aplica migraciones, obtiene el certificado TLS
(Let's Encrypt), levanta Nginx, crea los usuarios demo (`admin@demo.atylab.local` y
`<rol>@demo.atylab.local`, clave `DEMO_PASSWORD`) y carga el contenido de demostración.
Es repetible: para actualizar, `git pull` y volver a ejecutarlo.

La semilla demo sólo corre en `NODE_ENV=production` porque el override
`docker-compose.demo.yml` define `ALLOW_DEMO_SEED=true`; el despliegue productivo no lo usa.
