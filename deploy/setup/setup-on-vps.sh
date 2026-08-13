#!/usr/bin/env bash
# One-file production bootstrap. Run ON the VPS as root — no gh, no Mac, no repo.
# Copy this file to the box (scp or paste) and run:  bash setup-on-vps.sh <public-url>
#   e.g.  bash setup-on-vps.sh https://app.example.com
#
# Reuse for another project — override the identity when running:
#   APP_NAME=foo GHCR_OWNER=myorg bash setup-on-vps.sh https://foo.example.com
#
# It installs Docker, sets up the app + secrets + a restricted deploy key, then
# prints the values to paste into the GitHub web UI. After that, pushing a
# prd-X.Y.Z branch builds that version and deploys it here.
#
# The compose file / Caddyfile / scripts below mirror deploy/* in the repo (the
# repo copies are canonical for the sync.sh flow). Keep them in sync if changed.
set -euo pipefail
URL="${1:?usage: bash setup-on-vps.sh <public-url>   e.g. https://app.example.com}"
# Single domain source: strip scheme + any trailing slash → bare host for SITE_DOMAIN.
SITE_DOMAIN="${URL#*://}"; SITE_DOMAIN="${SITE_DOMAIN%/}"

# --- Project identity — names every resource; override via env for reuse -----
APP_NAME="${APP_NAME:-app}"
GHCR_OWNER="${GHCR_OWNER:-ga-mo}"
IMAGE="ghcr.io/$GHCR_OWNER/$APP_NAME:latest"
DIR="/opt/$APP_NAME"

# --- 1. Docker -------------------------------------------------------------
# get.docker.com covers Debian/Ubuntu/CentOS/RHEL/Fedora but rejects the RHEL
# clones (AlmaLinux/Rocky) — fall back to the CentOS docker-ce repo there.
if ! command -v docker >/dev/null; then
  if ! curl -fsSL https://get.docker.com | sh; then
    dnf -y install dnf-plugins-core
    dnf config-manager --add-repo https://download.docker.com/linux/centos/docker-ce.repo
    dnf -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
  systemctl enable --now docker
fi

# --- 2. Swap — only on small boxes (next build runs in CI, runtime is light) -
mem_mb=$(free -m | awk '/^Mem:/{print $2}')
if [ "$mem_mb" -lt 2048 ] && ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# --- 3. Firewall — SSH first so we never lock ourselves out ----------------
if command -v ufw >/dev/null; then
  ufw allow 22/tcp >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
  ufw --force enable
elif command -v firewall-cmd >/dev/null; then
  firewall-cmd --permanent --add-service={ssh,http,https} >/dev/null
  firewall-cmd --reload >/dev/null
fi

# --- 4. App files (compose + Caddyfile + scripts), embedded ----------------
mkdir -p "$DIR/backups"

# Resource names interpolate from APP_NAME in .env (written below) at compose time.
cat > "$DIR/docker-compose.yml" <<'YAML'
services:
  app:
    image: ${IMAGE:-ghcr.io/ga-mo/app:latest}
    container_name: ${APP_NAME:-app}-app
    restart: unless-stopped
    env_file: .env
    environment:
      NODE_ENV: production
      DATABASE_URI: postgres://${APP_NAME:-app}:${POSTGRES_PASSWORD}@postgres:5432/${APP_NAME:-app}
      SERVER_URL: https://${SITE_DOMAIN}
    volumes:
      - media:/app/media
    depends_on:
      postgres:
        condition: service_healthy
    expose:
      - "3000"
    healthcheck:
      test: ["CMD", "bun", "-e", "try{const r=await fetch('http://127.0.0.1:3000/');process.exit(r.ok?0:1)}catch{process.exit(1)}"]
      interval: 10s
      timeout: 8s
      retries: 5
      start_period: 40s

  postgres:
    image: postgres:17-alpine
    container_name: ${APP_NAME:-app}-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${APP_NAME:-app}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${APP_NAME:-app}
    volumes:
      - pg_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${APP_NAME:-app}"]
      interval: 5s
      timeout: 3s
      retries: 10

  caddy:
    image: caddy:2-alpine
    container_name: ${APP_NAME:-app}-caddy
    restart: unless-stopped
    environment:
      SITE_DOMAIN: ${SITE_DOMAIN}
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      - app

volumes:
  pg_data:
    name: ${APP_NAME:-app}_pg_data
  media:
    name: ${APP_NAME:-app}_media
  caddy_data:
    name: ${APP_NAME:-app}_caddy_data
  caddy_config:
    name: ${APP_NAME:-app}_caddy_config
YAML

# Serves the domain from SITE_DOMAIN (compose passes it in); Caddy auto-provisions
# the Let's Encrypt cert (DNS must already point at this box, ports 80+443 open).
cat > "$DIR/Caddyfile" <<'CADDY'
{$SITE_DOMAIN} {
	reverse_proxy app:3000
	request_body {
		max_size 25MB
	}
}
CADDY

cat > "$DIR/backup.sh" <<'SH'
#!/usr/bin/env bash
# DB + media backup. Usage: backup.sh [class] [info]
#   no args             → daily/manual   db-<TS>.dump          (DB + media)
#   backup.sh weekly    → weekly DB snap  db-weekly-<TS>.dump   (DB only)
#   backup.sh monthly   → monthly DB snap db-monthly-<TS>.dump  (DB only)
#   backup.sh predeploy 1.0.1 → pre-deploy   db-predeploy-1.0.1-<TS>.dump
# Each class keeps its own newest N (pruned separately). weekly/monthly are DB-only:
# a 512K dump is cheap to keep long, a 180M media tar is not (daily/predeploy carry media).
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
source .env
CLASS="${1:-}"; INFO="${2:-}"
OUT="$PWD/backups"
TS=$(date +%Y%m%d-%H%M%S)
mkdir -p "$OUT"
case "$CLASS" in
	weekly)  KEEP=8;  MEDIA=0 ;;
	monthly) KEEP=12; MEDIA=0 ;;
	*)       KEEP=7;  MEDIA=1 ;;
esac
stem="db"; [ -n "$CLASS" ] && stem+="-$CLASS"; [ -n "$INFO" ] && stem+="-$INFO"; stem+="-$TS"
mstem="${stem/#db/media}"
if [ -n "$CLASS" ]; then dbglob="db-$CLASS-*"; mglob="media-$CLASS-*"
else dbglob="db-[0-9]*"; mglob="media-[0-9]*"; fi
docker exec "${APP_NAME}-postgres" pg_dump -U "$APP_NAME" -Fc "$APP_NAME" > "$OUT/$stem.dump"
ls -1t "$OUT"/$dbglob.dump | tail -n +$((KEEP + 1)) | xargs -r rm -f
if [ "$MEDIA" = 0 ]; then echo "$(date -Is) backup ok -> $stem.dump (DB-only)"; exit 0; fi
# GNU tar (apk add), NOT busybox tar: busybox truncates silently on macOS ._* files.
docker run --rm -v "${APP_NAME}_media":/media -v "$OUT":/out alpine sh -c \
	"apk add --no-cache tar >/dev/null && tar -czf /out/$mstem.tar.gz -C /media ."
ls -1t "$OUT"/$mglob.tar.gz | tail -n +$((KEEP + 1)) | xargs -r rm -f
echo "$(date -Is) backup ok -> $stem.dump"
SH
chmod +x "$DIR/backup.sh"

cat > "$DIR/restore.sh" <<'SH'
#!/usr/bin/env bash
# Restore the DB + media from the latest backup (or paths passed as $1 $2).
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
source .env
OUT="$PWD/backups"
DB_DUMP="${1:-$(ls -1t "$OUT"/db-*.dump | head -1)}"
MEDIA_TAR="${2:-$(ls -1t "$OUT"/media-*.tar.gz | head -1)}"
running=$(docker inspect --format '{{.Config.Image}}' "${APP_NAME}-app" 2>/dev/null | sed 's#.*:##' || true)
echo "running app : ${running:-unknown}"
echo "DB    <- $DB_DUMP"; echo "media <- $MEDIA_TAR"
echo "⚠ If this dump's schema era differs from ${running:-?}, the app can break —"
echo "  pair with 'ops rollback <version>' to match. (cron dumps carry no version.)"
read -rp "This OVERWRITES the live DB and media. Type 'yes' to continue: " ok
[ "$ok" = yes ] || { echo aborted; exit 1; }
echo "● snapshotting current DB + media before overwrite (prerestore)"; ./backup.sh prerestore
# --no-owner/--no-acl: cross-role dumps (dev `app` → this box) don't error on OWNER/GRANT.
# Tolerate pg_restore's non-zero on ignorable warnings so the media restore below still runs.
if ! docker exec -i "${APP_NAME}-postgres" pg_restore -U "$APP_NAME" -d "$APP_NAME" \
     --no-owner --no-acl --clean --if-exists < "$DB_DUMP"; then
	echo "⚠ pg_restore reported warnings (often ignorable) — continuing to media"
fi
docker run --rm -v "${APP_NAME}_media":/media -v "$OUT":/out alpine sh -c \
	"rm -rf /media/* && tar -xzf /out/$(basename "$MEDIA_TAR") -C /media && chown -R 1000:1000 /media"
# A dev/push source DB carries Drizzle's dev marker (payload_migrations name 'dev', batch -1)
# → restored into a prod box the app HANGS on every page. Detect + tell how to fix.
devmark=$(docker exec "${APP_NAME}-postgres" psql -U "$APP_NAME" -d "$APP_NAME" -tAc \
	"select count(*) from payload_migrations where batch < 0 or name = 'dev'" 2>/dev/null | tr -dc '0-9') || true
if [ "${devmark:-0}" != 0 ]; then
	echo "⚠⚠ dev/push migration marker present — app will HANG. Fix:"
	echo "    docker exec ${APP_NAME}-postgres psql -U ${APP_NAME} -d ${APP_NAME} -c \"update payload_migrations set name='<TS>_<name>', batch=1 where name='dev'\""
	echo "    (<TS>_<name> from src/migrations/), then: docker compose restart app"
fi
echo "restore complete"
SH
chmod +x "$DIR/restore.sh"

# Management command for whoever maintains the server: `ops <command>`.
# Mirror of deploy/ops in the repo — keep the two in sync (sync.sh ships the repo copy).
cat > "$DIR/ops" <<'OPS'
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

app_name() { grep -E '^APP_NAME=' .env | cut -d= -f2- ; }

# The pinned image ref lives in .env's IMAGE= line — docker compose auto-loads .env,
# so every `docker compose` call below deploys exactly this image. set_image rewrites
# that line, which is how a deploy/rollback pins a specific version.
current_image() { grep -E '^IMAGE=' .env | cut -d= -f2- ; }
image_base()    { local r; r=$(current_image); echo "${r%:*}" ; }
set_image() {
  if grep -q '^IMAGE=' .env; then sed -i "s#^IMAGE=.*#IMAGE=$1#" .env
  else echo "IMAGE=$1" >> .env ; fi
}

health_status() {
  docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$1" 2>/dev/null || true
}

wait_healthy() {
  local c="$1" i
  for i in $(seq 1 36); do
    case "$(health_status "$c")" in healthy) return 0 ;; unhealthy) return 1 ;; esac
    sleep 5
  done
  return 1
}

PREV_IMAGE_FILE=.prev-image
BACKUP_VERSION_FILE=.backup-version

redeploy() {
  local app age tag="${1:-}"
  app=$(app_name)
  # Record the rollback target ONLY when the live container is healthy now, so
  # hammering fixes onto one version keeps it pointing at the last version that worked.
  if [ "$(health_status "${app}-app")" = healthy ]; then
    docker inspect --format '{{.Config.Image}}' "${app}-app" > "$PREV_IMAGE_FILE"
  fi
  [ -n "$tag" ] && set_image "$(image_base):$tag"
  echo "● deploying $(current_image)"
  # One pre-deploy snapshot per version — re-pushing fixes onto the same version skips it.
  local dver; dver=$(current_image); dver="${dver##*:}"
  if ! docker ps --format '{{.Names}}' | grep -qx "${app}-postgres"; then
    echo "● no running DB yet — skipping pre-deploy backup (fresh box)"
  elif [ "$(cat "$BACKUP_VERSION_FILE" 2>/dev/null || true)" = "$dver" ]; then
    echo "● already snapshotted for $dver — skipping pre-deploy backup"
  else
    echo "● snapshotting DB + media before deploying $dver"
    ./backup.sh predeploy "$dver"
    echo "$dver" > "$BACKUP_VERSION_FILE"
  fi
  [ "${PULL:-1}" = 0 ] || docker compose pull   # PULL=0 for a locally-loaded image (build-and-ship)
  docker compose up -d
  if wait_healthy "${app}-app"; then echo "✓ deploy healthy"; return 0; fi
  echo "✗ new image never became healthy — its logs:"
  docker compose logs --no-color --tail=200 app || true
  echo "↩ inspect, then run 'ops rollback' to restore the previous version"
  return 1
}

rollback() {
  local app target leaving
  app=$(app_name)
  leaving=$(docker inspect --format '{{.Config.Image}}' "${app}-app" 2>/dev/null | sed 's#.*:##' || true)
  if [ -n "${1:-}" ]; then target="$(image_base):$1"
  else target=$(cat "$PREV_IMAGE_FILE" 2>/dev/null || true) ; fi
  [ -n "$target" ] || { echo "no rollback target (give a version, or $PREV_IMAGE_FILE is missing)"; return 1; }
  echo "↩ rolling back to ${target}"
  set_image "$target"
  docker compose pull app
  docker compose up -d app
  if wait_healthy "${app}-app"; then
    echo "✓ rolled back to ${target}"
    echo "  DB untouched — for an additive migration that's all you need (no restore)."
    return 0
  fi
  echo "✗ still unhealthy — ${leaving:-previous version} likely ran a destructive migration."
  local d m
  d=$(ls -1t "backups/db-predeploy-${leaving}-"*.dump 2>/dev/null | head -1) || true
  m=$(ls -1t "backups/media-predeploy-${leaving}-"*.tar.gz 2>/dev/null | head -1) || true
  [ -n "$d" ] && echo "  ops restore $d $m" || echo "  restore the pre-deploy snapshot: ops restore"
  return 1
}

case "${1:-help}" in
  redeploy) redeploy "${2:-}" ;;
  rollback) rollback "${2:-}" ;;
  restart)  docker compose restart ;;
  start)    docker compose up -d ;;
  stop)     docker compose down ;;
  status)   docker compose ps ;;
  logs)     docker compose logs -f --tail=100 "${2:-app}" ;;
  backup)   ./backup.sh ;;
  restore)  ./restore.sh "${@:2}" ;;
  *) cat <<USAGE
${0##*/} <command>
  redeploy [ver]  deploy a version (e.g. 1.0.1), or the pinned one; no auto-rollback on failure
  rollback [ver]  re-pin a version, or the last healthy one before this (.prev-image)
  restart     bounce the containers, no pull
  start/stop  start / stop the stack
  status      container status
  logs [svc]  follow logs (default: app)
  backup      back up the DB + media now
  restore     restore from the latest backup (OVERWRITES live)
USAGE
  ;;
esac
OPS
chmod +x "$DIR/ops"
ln -sf "$DIR/ops" /usr/local/bin/ops

# Restricted CI entrypoint: the deploy key's forced command runs this. It reads the
# ref the client asked for (SSH_ORIGINAL_COMMAND), validates its FORMAT (a prod release
# X.Y.Z or an env build <env>-<sha>), then deploys it via ops. No shell, no other command.
cat > "$DIR/deploy-trigger" <<'SH'
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
ref="${SSH_ORIGINAL_COMMAND:-}"
[[ "$ref" =~ ^([0-9]+\.[0-9]+\.[0-9]+|[a-z]+-[0-9a-f]{7,40})$ ]] \
  || { echo "refusing: '$ref' is not X.Y.Z or <env>-<sha>" >&2; exit 1; }
exec ./ops redeploy "$ref"
SH
chmod +x "$DIR/deploy-trigger"

# --- 5. Secrets (.env) — generated here, never leave the box ---------------
if [ ! -f "$DIR/.env" ]; then
  umask 077
  cat > "$DIR/.env" <<EOF
APP_NAME=$APP_NAME
POSTGRES_PASSWORD=$(openssl rand -hex 16)
PAYLOAD_SECRET=$(openssl rand -hex 32)
SITE_DOMAIN=$SITE_DOMAIN
IMAGE=$IMAGE
EOF
  chmod 600 "$DIR/.env"
fi

# --- 6. Restricted deploy key (CI uses this to trigger a deploy) -----------
# The forced command runs deploy-trigger, which validates the version CI sends and
# runs `ops redeploy <version>`. A leaked key can ONLY deploy a valid X.Y.Z version.
KEY=/root/.ssh/${APP_NAME}-deploy
[ -f "$KEY" ] || ssh-keygen -t ed25519 -f "$KEY" -N "" -C github-actions-deploy -q
mkdir -p /root/.ssh && chmod 700 /root/.ssh && touch /root/.ssh/authorized_keys
fc="command=\"$DIR/deploy-trigger\",no-agent-forwarding,no-port-forwarding,no-X11-forwarding,no-pty"
grep -qF "$(cat "$KEY.pub")" /root/.ssh/authorized_keys \
  || printf '%s %s\n' "$fc" "$(cat "$KEY.pub")" >> /root/.ssh/authorized_keys

# --- 7. GHCR login (private image) -----------------------------------------
if ! grep -q ghcr.io /root/.docker/config.json 2>/dev/null; then
  read -rsp "Paste a GitHub read:packages PAT (to pull the image): " pat; echo
  printf '%s' "$pat" | docker login ghcr.io -u "$GHCR_OWNER" --password-stdin
fi

# --- 8. Backup cron --------------------------------------------------------
# Daily DB+media, plus long-horizon DB-only tiers (weekly Sun, monthly 1st). Staggered
# so no two runs dump at once; each tier prunes its own class (see backup.sh).
cat > /etc/cron.d/${APP_NAME}-backup <<CRON
0 3 * * *   root $DIR/backup.sh         >> $DIR/backup.log 2>&1
30 3 * * 0  root $DIR/backup.sh weekly  >> $DIR/backup.log 2>&1
45 3 1 * *  root $DIR/backup.sh monthly >> $DIR/backup.log 2>&1
CRON
chmod 644 /etc/cron.d/${APP_NAME}-backup

# --- 9. What to paste into GitHub ------------------------------------------
IP=$(curl -fsS https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
cat <<EOF

================================================================
✓ VPS ready. Now in the GitHub web UI (repo → Settings →
  Secrets and variables → Actions), add:

  Secret    VPS_HOST        = $IP
  Secret    VPS_DEPLOY_KEY  = (the private key printed below)

----- VPS_DEPLOY_KEY — copy everything between the lines --------
$(cat "$KEY")
----------------------------------------------------------------
(restricted key: even if seen, it can ONLY trigger a deploy)

Then release by pushing a branch named prd-X.Y.Z (e.g. prd-1.0.0):
CI builds ghcr image :X.Y.Z and deploys that version here.

Day-to-day on this box: run \`ops\` (e.g. ops rollback, ops
logs, ops backup, ops restore). \`ops help\` lists them.
================================================================
EOF
