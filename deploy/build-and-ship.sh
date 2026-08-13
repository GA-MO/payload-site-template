#!/usr/bin/env bash
# [Run LOCALLY] Offline fallback for when CI / GHCR is unavailable: build the image
# on this machine (amd64 — the 1GB VPS OOMs on `next build`), ship it over SSH, and
# restart. The normal path is CI → push a prd-X.Y.Z branch builds + deploys that version.
# The site URL is runtime (SERVER_URL in the VPS .env), so nothing is baked here.
# Usage: ./build-and-ship.sh <vps-host>   (SSH_KEY=..., default ~/.ssh/app-vps)
set -euo pipefail
HOST="${1:?usage: build-and-ship.sh <vps-host>}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/app-vps}"
cd "$(git rev-parse --show-toplevel)"
source ./deploy/app.env
IMAGE="ghcr.io/$GHCR_OWNER/$APP_NAME:latest"

docker build --platform linux/amd64 -t "$IMAGE" .
docker save "$IMAGE" | gzip | ssh -i "$SSH_KEY" "root@$HOST" 'gunzip | docker load'
# Pin :latest (the tag we just loaded) and deploy it WITHOUT pulling — PULL=0 so the
# freshly-loaded local image isn't clobbered by whatever :latest sits on GHCR.
ssh -i "$SSH_KEY" "root@$HOST" "cd /opt/$APP_NAME && PULL=0 ./ops redeploy latest"
echo "✓ built locally and deployed to $HOST (migrations auto-apply on boot)"
