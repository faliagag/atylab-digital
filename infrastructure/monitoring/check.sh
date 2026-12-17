#!/usr/bin/env bash
# Verificación periódica de la instalación (Fase 10). Pensada para el cron del host, p. ej. cada 5 minutos:
#   */5 * * * * /opt/atylab/infrastructure/monitoring/check.sh >> /var/log/atylab-check.log 2>&1
# Revisa: salud de la API (base y Redis), espacio en disco, antigüedad del último respaldo y vencimiento del certificado TLS.
# Sale con código 1 si algo falla. Si ALERT_WEBHOOK_URL está definido (canal que elija ATYLAB), envía allí el resumen.
set -uo pipefail

HEALTH_URL="${HEALTH_URL:-https://localhost/api/v1/health}"
BACKUP_DIR="${BACKUP_DIR:-/opt/atylab/backups}"
BACKUP_MAX_HOURS="${BACKUP_MAX_HOURS:-26}"
DISK_MAX_PCT="${DISK_MAX_PCT:-85}"
TLS_HOST="${TLS_HOST:-}"
TLS_MIN_DAYS="${TLS_MIN_DAYS:-14}"

alerts=()
now="$(date '+%d-%m-%Y %H:%M:%S')"

# 1. Salud de la API
body="$(curl -fsS -k --max-time 10 "$HEALTH_URL" 2>/dev/null)" || alerts+=("API sin respuesta en $HEALTH_URL")
if [[ -n "${body:-}" ]] && ! grep -q '"database":"ok"' <<<"$body"; then alerts+=("API responde pero la base de datos no: $body"); fi

# 2. Disco
pct="$(df -P / | awk 'NR==2 {gsub("%","",$5); print $5}')"
if [[ "${pct:-0}" -ge "$DISK_MAX_PCT" ]]; then alerts+=("Disco al ${pct}% (umbral ${DISK_MAX_PCT}%)"); fi

# 3. Respaldo reciente
if [[ -d "$BACKUP_DIR" ]]; then
  newest="$(find "$BACKUP_DIR" -name 'atylab_*.dump.enc' -printf '%T@\n' 2>/dev/null | sort -n | tail -1)"
  if [[ -z "$newest" ]]; then
    alerts+=("No hay respaldos en $BACKUP_DIR")
  else
    age_h=$(( ( $(date +%s) - ${newest%.*} ) / 3600 ))
    if [[ "$age_h" -ge "$BACKUP_MAX_HOURS" ]]; then alerts+=("Último respaldo hace ${age_h} h (máximo ${BACKUP_MAX_HOURS} h)"); fi
  fi
else
  alerts+=("Directorio de respaldos no encontrado: $BACKUP_DIR")
fi

# 4. Certificado TLS
if [[ -n "$TLS_HOST" ]]; then
  end="$(echo | openssl s_client -servername "$TLS_HOST" -connect "$TLS_HOST:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
  if [[ -z "$end" ]]; then
    alerts+=("No se pudo leer el certificado de $TLS_HOST")
  else
    days=$(( ( $(date -d "$end" +%s) - $(date +%s) ) / 86400 ))
    if [[ "$days" -lt "$TLS_MIN_DAYS" ]]; then alerts+=("Certificado de $TLS_HOST vence en ${days} días"); fi
  fi
fi

if [[ ${#alerts[@]} -eq 0 ]]; then
  echo "$now OK"
  exit 0
fi

msg="ATYLAB $now — ${#alerts[@]} alerta(s): $(printf '%s | ' "${alerts[@]}")"
echo "$msg"
if [[ -n "${ALERT_WEBHOOK_URL:-}" ]]; then
  curl -fsS --max-time 10 -H 'Content-Type: application/json' \
    -d "$(printf '{"text":%s}' "$(printf '%s' "$msg" | python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))')")" \
    "$ALERT_WEBHOOK_URL" >/dev/null || echo "$now no se pudo enviar la alerta al webhook"
fi
exit 1
