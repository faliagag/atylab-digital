# Despliegue en VPS

Dimensionamiento inicial: 8 vCPU, 16 GB RAM, 250 GB NVMe, Ubuntu Server 24.04 LTS.

## 1. Preparar el servidor

```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install ca-certificates curl ufw fail2ban unattended-upgrades certbot rclone
# Docker Engine oficial: https://docs.docker.com/engine/install/ubuntu/
sudo ufw default deny incoming && sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
sudo adduser --disabled-password atylab && sudo usermod -aG docker atylab
```

SSH sólo con llave; deshabilitar login de root y por contraseña.

## 2. DNS y certificados

Registros A para `app`, `api`, `clientes`, `verificar`, `docs` `.atylab.cl` → IP del VPS.

```bash
sudo certbot certonly --standalone -d atylab.cl -d app.atylab.cl -d api.atylab.cl -d clientes.atylab.cl -d verificar.atylab.cl -d docs.atylab.cl
```

(Renovación: `certbot renew --webroot -w /var/lib/docker/volumes/atylab_certbot-webroot/_data` + `docker compose exec nginx nginx -s reload` en cron.)

## 3. Primera instalación

```bash
git clone https://github.com/faliagag/atylab-digital.git /opt/atylab && cd /opt/atylab
cp .env.example .env && chmod 600 .env && nano .env      # completar TODOS los secretos
docker compose build
docker compose up -d postgres redis minio
docker compose run --rm migrate                         # migraciones + semilla estructural
docker compose up -d
docker compose ps                                       # todos "healthy"
```

Ingresar en `https://app.atylab.cl` con `SEED_SUPERADMIN_EMAIL`; el sistema exige cambiar la contraseña y se recomienda activar MFA de inmediato. Luego borrar `SEED_SUPERADMIN_PASSWORD` del `.env`.

## 4. Actualización

```bash
cd /opt/atylab && docker compose run --rm backup        # respaldo previo obligatorio
git fetch && git checkout <tag-de-versión>
docker compose build && docker compose run --rm migrate && docker compose up -d
```

Nunca desplegar a producción sin autorización explícita y sin respaldo previo.

## 5. Operación

- Logs: `docker compose logs -f api` (rotación json-file 5×20 MB por servicio). El `x-correlation-id` cruza Nginx, API y bitácora.
- Salud: `GET /api/v1/health`.
- Monitoreo: `infrastructure/monitoring/check.sh` en el cron del host cada 5 minutos (salud de la API, disco, respaldo de menos de 26 h y vencimiento del certificado). Variables: `HEALTH_URL`, `BACKUP_DIR`, `TLS_HOST` y, opcional, `ALERT_WEBHOOK_URL`.
- Antes del primer ingreso de usuarios reales, completar `GO_LIVE.md`.
- Límites de recursos y reinicio automático definidos en `docker-compose.yml`.

## Nota de validación

En el entorno de desarrollo se verificó: `docker compose config`, inicialización de PostgreSQL con roles separados, migraciones, semilla, respaldo cifrado y restauración. La construcción de las imágenes `api`/`web` no pudo completarse allí porque ese entorno no permite descargas desde el interior de `docker build`; debe verificarse en el primer despliegue en el VPS.
