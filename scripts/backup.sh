#!/usr/bin/env bash
set -euo pipefail

backup_dir="${1:-backups}"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
destination="${backup_dir}/${timestamp}"

mkdir -p "${destination}"
destination_abs="$(cd "${destination}" && pwd)"

echo "Backing up PostgreSQL..."
docker compose exec -T postgres \
  pg_dump -U wa_bot -d wa_bot --format=custom \
  > "${destination}/wa-bot.dump"

app_container="$(docker compose ps -q app)"
if [[ -z "${app_container}" ]]; then
  echo "App container is not running; cannot locate WhatsApp volume." >&2
  exit 1
fi

whatsapp_volume="$(
  docker inspect \
    --format '{{range .Mounts}}{{if eq .Destination "/app/data/whatsapp-auth"}}{{.Name}}{{end}}{{end}}' \
    "${app_container}"
)"
if [[ -z "${whatsapp_volume}" ]]; then
  echo "WhatsApp auth volume was not found." >&2
  exit 1
fi

echo "Backing up WhatsApp sessions..."
docker run --rm \
  -v "${whatsapp_volume}:/source:ro" \
  -v "${destination_abs}:/backup" \
  alpine:3.21 \
  tar -C /source -czf /backup/whatsapp-auth.tar.gz .

cat > "${destination}/metadata.txt" <<EOF
created_at=${timestamp}
postgres_database=wa_bot
whatsapp_volume=${whatsapp_volume}
master_key_required=true
EOF

echo "Backup created at ${destination}"
echo "Store .env and MASTER_ENCRYPTION_KEY separately in an encrypted secret manager."
