#!/usr/bin/env bash
set -euo pipefail

backup_dir="${1:-}"
if [[ -z "${backup_dir}" || ! -d "${backup_dir}" ]]; then
  echo "Usage: bash scripts/restore.sh <backup-directory>" >&2
  exit 1
fi
if [[ ! -f "${backup_dir}/wa-bot.dump" || ! -f "${backup_dir}/whatsapp-auth.tar.gz" ]]; then
  echo "Backup directory is incomplete." >&2
  exit 1
fi
backup_dir="$(cd "${backup_dir}" && pwd)"

read -r -p "This will replace the current database and WhatsApp sessions. Continue? [y/N] " confirmation
if [[ "${confirmation}" != "y" && "${confirmation}" != "Y" ]]; then
  echo "Restore cancelled."
  exit 0
fi

docker compose stop app

echo "Restoring PostgreSQL..."
docker compose exec -T postgres \
  pg_restore -U wa_bot -d wa_bot --clean --if-exists --no-owner \
  < "${backup_dir}/wa-bot.dump"

app_container="$(docker compose ps -a -q app)"
if [[ -z "${app_container}" ]]; then
  app_container="$(docker compose create app >/dev/null && docker compose ps -q app)"
fi
whatsapp_volume="$(
  docker inspect \
    --format '{{range .Mounts}}{{if eq .Destination "/app/data/whatsapp-auth"}}{{.Name}}{{end}}{{end}}' \
    "${app_container}"
)"

echo "Restoring WhatsApp sessions..."
docker run --rm \
  -v "${whatsapp_volume}:/target" \
  -v "${backup_dir}:/backup:ro" \
  alpine:3.21 \
  sh -ec 'find /target -mindepth 1 -delete && tar -C /target -xzf /backup/whatsapp-auth.tar.gz'

docker compose up -d app
echo "Restore complete. Verify /health and WhatsApp worker status."
