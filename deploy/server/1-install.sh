#!/bin/bash
# Installs our own Supabase on a fresh Ubuntu server.  Usage: sudo bash 1-install.sh <api host> <web address>
#   e.g. sudo bash 1-install.sh api.example.com https://allaboutpet.vercel.app
set -euo pipefail
API=${1:?api host, e.g. api.example.com}; SITE=${2:?web address, e.g. https://allaboutpet.vercel.app}
HERE=$(cd "$(dirname "$0")" && pwd); BASE=${AAP_BASE:-/opt}; DIR=$BASE/aap; REF=self-hosted/v0.8.7
[ "$(id -u)" = 0 ] || { echo "รันด้วย sudo"; exit 1; }
[ -e "$DIR" ] && { echo "$DIR มีอยู่แล้ว ไม่ติดตั้งทับ"; exit 1; }
MEM=$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo); [ "$MEM" -ge 3500 ] || { echo "เครื่องมีแรม ${MEM}MB ต้องมีอย่างน้อย 4GB"; exit 1; }

mkdir -p "$BASE"; cd "$BASE"
curl -fsSL "https://raw.githubusercontent.com/supabase/supabase/$REF/docker/setup.sh" -o /tmp/aap-setup.sh
sh /tmp/aap-setup.sh -y --ref "$REF" -p aap ${SKIP_DEPS:+--skip-deps}
cd "$DIR"; chmod 600 .env
put() { grep -q "^$1=" .env && sed -i "s|^$1=.*|$1=$2|" .env || echo "$1=$2" >> .env; }
put SUPABASE_PUBLIC_URL "https://$API"
put API_EXTERNAL_URL "https://$API/auth/v1"
put SITE_URL "$SITE"
put API_GW_HTTP_PORT 127.0.0.1:8000
put DISABLE_SIGNUP true                 # accounts are made by the admin (หน้าจัดการผู้ใช้), not by strangers
put COMPOSE_FILE docker-compose.yml:docker-compose.aap.yml
put TUNNEL_TOKEN ""
cp "$HERE/docker-compose.aap.yml" .
cp -r "$HERE/../../supabase/functions/create-user" volumes/functions/
docker compose up -d --wait
install -m 700 "$HERE/backup.sh" "$HERE/2-export.sh" "$HERE/3-import.sh" "$DIR/"
if [ -d /etc/cron.d ]; then
  echo "30 19 * * * root $DIR/backup.sh >> /var/log/aap-backup.log 2>&1" > /etc/cron.d/aap-backup   # 02:30 Thai time
fi
echo; echo "ติดตั้งเสร็จ ขั้นต่อไป: 2-export.sh"
