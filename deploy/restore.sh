#!/usr/bin/env bash
# Restore the DB + media from a backup. Runs on the VPS (`ops restore`).
# Defaults to the latest backup of each; pass paths to pick specific ones:
#   restore.sh backups/db-XXXX.dump backups/media-XXXX.tar.gz
# Seeding from a DEV DB? Use `pg_dump --data-only` (so the dev push-mode migration
# ledger isn't carried over — see the dev-marker check at the end), or expect the
# warning below and fix the marker.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
source .env   # APP_NAME names the container + volume

OUT="$PWD/backups"
DB_DUMP="${1:-$(ls -1t "$OUT"/db-*.dump | head -1)}"
MEDIA_TAR="${2:-$(ls -1t "$OUT"/media-*.tar.gz | head -1)}"

# A restore brings back the dump's schema era. If that differs from the app version
# running now, the app can break — so surface both and tell the operator to pair the
# restore with a matching rollback. We can't reliably auto-detect compatibility
# (cron dumps carry no version), so this informs rather than blocks.
running=$(docker inspect --format '{{.Config.Image}}' "${APP_NAME}-app" 2>/dev/null | sed 's#.*:##' || true)
case "$(basename "$DB_DUMP")" in
  db-predeploy-*) era="schema from BEFORE $(basename "$DB_DUMP" | sed -E 's/^db-predeploy-([0-9.]+)-.*/\1/') was deployed" ;;
  *)              era="daily snapshot — app version at backup time not recorded" ;;
esac

echo "running app : ${running:-unknown}"
echo "DB    <- $DB_DUMP"
echo "              ($era)"
echo "media <- $MEDIA_TAR"
echo "⚠ Restoring a dump from a different schema era than the running app (${running:-?})"
echo "  can break it. If this dump predates a schema change, also roll the app to a"
echo "  matching version:  ops rollback <version>  (then restore)."
read -rp "This OVERWRITES the live database and media. Type 'yes' to continue: " ok
[ "$ok" = "yes" ] || { echo "aborted"; exit 1; }

# Snapshot what we're about to overwrite, into its own retention class. This makes a
# restore undoable (wrong dump → restore the prerestore one back) and lets you recover
# the current data after rolling forward again. Skipped if it's the dump we'd overwrite.
echo "● snapshotting the current DB + media before overwriting (class: prerestore)"
./backup.sh prerestore

# Database — clean existing objects, then restore. --no-owner/--no-acl so a dump from a
# DB with a different role name (e.g. dev's `app` → this box's user) doesn't spew
# OWNER/GRANT "role does not exist" errors. pg_restore still exits 1 on ANY ignorable
# warning, and `set -e` would then skip the media restore below — so tolerate non-zero
# here (surfacing it) instead of aborting with the media half-restored.
if ! docker exec -i "${APP_NAME}-postgres" pg_restore -U "$APP_NAME" -d "$APP_NAME" \
     --no-owner --no-acl --clean --if-exists < "$DB_DUMP"; then
  echo "⚠ pg_restore reported warnings (often ignorable, e.g. cross-role) — continuing to media"
fi

# Media — wipe the volume, extract, then chown to the container's runtime user.
# The app runs as uid 1000; a tar made elsewhere can carry other uids, which causes
# EACCES on upload until ownership is fixed.
docker run --rm -v "${APP_NAME}_media":/media -v "$OUT":/out alpine sh -c \
	"apk add --no-cache tar >/dev/null && rm -rf /media/* && tar -xzf /out/$(basename "$MEDIA_TAR") -C /media && chown -R 1000:1000 /media"

# A dev/push-mode source DB carries Drizzle's dev marker (payload_migrations row name
# 'dev', batch -1) instead of a real migration name. Restored into a production box it
# makes the app HANG on every page (the static shell serves, but anything calling
# getPayload never resolves). Detect it and tell the operator how to align it.
devmark=$(docker exec "${APP_NAME}-postgres" psql -U "$APP_NAME" -d "$APP_NAME" -tAc \
	"select count(*) from payload_migrations where batch < 0 or name = 'dev'" 2>/dev/null | tr -dc '0-9') || true
if [ "${devmark:-0}" != 0 ]; then
	echo "⚠⚠ This dump came from a dev/push DB — payload_migrations holds the 'dev'/-1 marker."
	echo "    The production app will HANG until you set it to your committed migration:"
	echo "    docker exec ${APP_NAME}-postgres psql -U ${APP_NAME} -d ${APP_NAME} \\"
	echo "      -c \"update payload_migrations set name='<TS>_<name>', batch=1 where name='dev'\""
	echo "    (<TS>_<name> = the file in src/migrations/), then: docker compose restart app"
fi

echo "restore complete — restart the app if it caches anything: docker compose restart app"
