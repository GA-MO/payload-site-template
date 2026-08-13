#!/usr/bin/env bash
# Back up the production DB + media volume. Runs on the VPS.
# Manual: `ops backup` (on the VPS). Scheduled: cron — daily 03:00, weekly Sun 03:30,
# monthly 1st 03:45 (set up at install). Restore with restore.sh.
#
# Usage: backup.sh [class] [info]
#   no args            → daily/manual snapshot   db-<TS>.dump           (DB + media)
#   backup.sh weekly   → weekly DB snapshot      db-weekly-<TS>.dump    (DB only)
#   backup.sh monthly  → monthly DB snapshot     db-monthly-<TS>.dump   (DB only)
#   backup.sh predeploy 1.0.1 → pre-deploy snap  db-predeploy-1.0.1-<TS>.dump
# Each class keeps its own newest N, pruned separately — so a launch day's many
# pre-deploy snapshots never evict the daily history, and vice versa. The version
# in the name says exactly which deploy a pre-deploy snapshot is the "before" of.
# weekly/monthly are the "recover further back" tiers: DB-only, because a 512K dump
# is cheap to keep for a year but a 180M media tar is not, and media barely changes
# between them (the daily + predeploy tiers still carry recent media).
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
source .env   # APP_NAME names the container + volume (other vars unused here)

CLASS="${1:-}"   # daily(empty) | weekly | monthly | predeploy ; empty = daily/manual
INFO="${2:-}"    # extra id baked into the name, e.g. the version
OUT="$PWD/backups"
TS=$(date +%Y%m%d-%H%M%S)
mkdir -p "$OUT"

# Per-class retention count + whether this tier also snapshots media. weekly/monthly
# are DB-only long-horizon tiers (see header); everything else keeps DB + media.
case "$CLASS" in
	weekly)  KEEP=8;  MEDIA=0 ;;   # ~2 months of weekly DB snapshots
	monthly) KEEP=12; MEDIA=0 ;;   # ~1 year of monthly DB snapshots
	*)       KEEP=7;  MEDIA=1 ;;   # daily / predeploy / prerestore: DB + media
esac

# Build the name stem: db-[class-][info-]<TS>. The retention glob groups by class:
# unlabeled (daily) = db-[0-9]* (timestamp starts with a digit); a class = db-<class>-*.
stem="db"; [ -n "$CLASS" ] && stem+="-$CLASS"; [ -n "$INFO" ] && stem+="-$INFO"; stem+="-$TS"
mstem="${stem/#db/media}"
if [ -n "$CLASS" ]; then dbglob="db-$CLASS-*"; mglob="media-$CLASS-*"
else dbglob="db-[0-9]*"; mglob="media-[0-9]*"; fi

# Database — custom-format dump (restores with pg_restore). Retain the newest KEEP.
docker exec "${APP_NAME}-postgres" pg_dump -U "$APP_NAME" -Fc "$APP_NAME" > "$OUT/$stem.dump"
ls -1t "$OUT"/$dbglob.dump | tail -n +$((KEEP + 1)) | xargs -r rm -f

# DB-only tiers stop here (see header). Media — tar the named volume's contents via a
# throwaway alpine container. Use GNU tar (apk add), NOT alpine's busybox tar: busybox
# silently produces a TRUNCATED archive when the tree contains macOS AppleDouble (._*)
# files, so the backup looks fine (exit 0) but restores short. GNU tar handles them.
if [ "$MEDIA" = 0 ]; then
	echo "$(date -Is) backup ok -> $stem.dump ($(du -h "$OUT/$stem.dump" | cut -f1)), DB-only ($CLASS tier)"
	exit 0
fi
docker run --rm -v "${APP_NAME}_media":/media -v "$OUT":/out alpine sh -c \
	"apk add --no-cache tar >/dev/null && tar -czf /out/$mstem.tar.gz -C /media ."
ls -1t "$OUT"/$mglob.tar.gz | tail -n +$((KEEP + 1)) | xargs -r rm -f

echo "$(date -Is) backup ok -> $stem.dump ($(du -h "$OUT/$stem.dump" | cut -f1)), $mstem.tar.gz ($(du -h "$OUT/$mstem.tar.gz" | cut -f1))"
