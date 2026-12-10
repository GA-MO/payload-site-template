#!/usr/bin/env bash
# [Run LOCALLY] Ship the infra files (compose, Caddyfile, backup/restore, ops)
# from the repo to a VPS. The CI deploy only pulls the image — run this whenever any
# of those files change, or the box keeps running stale host scripts.
# Day-to-day ops live in `ops` on the VPS, not here.
#
# Usage: ./sync.sh <vps-host> [app-name]
#   app-name defaults to deploy/app.env's APP_NAME (prod → /opt/app). Pass it to
#   target another env's box, e.g. UAT:  ./sync.sh <uat-host> app-uat → /opt/app-uat
#   (admin SSH key via SSH_KEY=..., default ~/.ssh/app-vps)
set -euo pipefail
HOST="${1:?usage: sync.sh <vps-host> [app-name]}"
APP_OVERRIDE="${2:-}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/app-vps}"
cd "$(git rev-parse --show-toplevel)/deploy"
source ./app.env
# An explicit arg wins over app.env so one repo can sync to UAT and prod boxes.
APP_NAME="${APP_OVERRIDE:-$APP_NAME}"
DIR=/opt/$APP_NAME

echo "→ syncing infra files to $HOST:$DIR (APP_NAME=$APP_NAME)"
ssh -i "$SSH_KEY" "root@$HOST" "mkdir -p $DIR"
scp -i "$SSH_KEY" docker-compose.prod.yml "root@$HOST:$DIR/docker-compose.yml"
scp -i "$SSH_KEY" Caddyfile backup.sh restore.sh ops deploy-trigger "root@$HOST:$DIR/"
ssh -i "$SSH_KEY" "root@$HOST" \
  "chmod +x $DIR/backup.sh $DIR/restore.sh $DIR/ops $DIR/deploy-trigger && ln -sf $DIR/ops /usr/local/bin/ops"
echo "✓ synced infra files to $HOST:$DIR"
