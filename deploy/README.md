# Deploy (Docker Compose)

Self-hosted production on a single VPS: app + Postgres + Caddy. CI builds and
deploys; the server is managed with `ops` on the box.

## Flow (CD — release by pushing a `prd-X.Y.Z` branch)

```
push branch prd-1.0.1 ─► GitHub Actions: build linux/amd64
                          → push ghcr :1.0.1 (+ :latest) → ssh deploy 1.0.1
                                                                       │
                                  VPS: ops redeploy 1.0.1 (health-checked) ◄┘
```

`.github/workflows/deploy.yml` has two jobs: **build** (derives the version from
the branch name, tags `ghcr.io/ga-mo/app:X.Y.Z` + `:latest`) and **deploy**
(SSHes into the VPS and triggers `ops redeploy X.Y.Z`). Pushing a `prd-X.Y.Z`
branch runs both — `main` does **not** auto-deploy.

**Releasing / hot-fixing.** Cut a release by pushing a branch named for the
version: `git switch -c prd-1.0.1 && git push -u origin prd-1.0.1`. To fix
something on that same version during a launch, commit and push to the **same**
`prd-1.0.1` branch again — each push rebuilds `:1.0.1` and redeploys. The version
is therefore mutable while you stabilise it; bump to `prd-1.0.2` for the next
release. Rollback targets are the version _numbers_ (see below), not individual
pushes — you roll forward on `1.0.1` until it's healthy, and roll back to `1.0.0`.

**Auth:** the GHCR package is **private**; the VPS holds a `read:packages` PAT
(`docker login ghcr.io`) so it can pull. The deploy job authenticates with the
`VPS_DEPLOY_KEY` secret — a **restricted** SSH key. Its `authorized_keys` entry
forces `deploy-trigger`, which validates the version (`^[0-9]+\.[0-9]+\.[0-9]+$`)
before running `ops redeploy <version>` — so a leaked key can only deploy a
validly-named version, nothing else.

**Failed deploy & rollback:** `ops redeploy X.Y.Z` pins that version (in `.env`'s
`IMAGE=` line), takes one pre-deploy snapshot of the DB + media (`backup.sh`) — the
**first** deploy of a version only, so hot-fixing the same version line all day
doesn't re-tar media every push (the daily cron is the floor for everything else) —
then pulls + starts it and waits for the app's healthcheck. If it never goes healthy it dumps the broken container's
logs to the deploy output (so the error lands in the CI log) and exits non-zero (red
in CI), but **leaves the bad container running so you can inspect it** — it does not
auto-rollback. To restore service, SSH in and run `ops rollback`.

`ops redeploy` records the **last version that was healthy** to `.prev-image` (only
when the live container is actually healthy — so pushing fix after fix onto a broken
`1.0.1` keeps the rollback target on the previous good `1.0.0`). `ops rollback` with
no argument re-pins that recorded version; `ops rollback 1.0.0` jumps to any specific
version (it pulls first, so it works even if the local image was pruned — the tag is
re-fetched from GHCR). `.prev-image` holds one step back; to skip further, name the
version explicitly.

Rollback is **app-only** — re-pinning the image does not touch the DB, and Payload
migrations (`prodMigrations`) have already applied on boot, before the healthcheck.
That's fine for an additive migration (the old image ignores the new columns). For a
**destructive** migration the old image can't read the new schema, so also restore
the pre-deploy snapshot: `ops restore` (overwrites live DB + media — it loses any
writes since the snapshot, so it's a deliberate break-glass, not the default). The
project's destructive-migration rules in `AGENTS.md` (expand → backfill → contract)
are what keep this case rare.

**Domain — one variable.** `SITE_DOMAIN` (bare host, in the VPS `.env`) is the
single source of truth. Caddy serves it (auto-HTTPS) and compose derives the app's
`SERVER_URL=https://$SITE_DOMAIN`, read at request time by `robots.txt`/`sitemap.xml`
and `metadataBase` (which prefixes every page's OG/Twitter image + canonical link).
Nothing is baked into the image; the Caddyfile is domain-agnostic.

To change domain: (1) point the new DNS A record at this box and wait for it to
resolve; (2) edit the one `SITE_DOMAIN` line in `/opt/<APP_NAME>/.env`; (3)
**recreate** so both containers re-read the env — `docker compose up -d`
(or `ops start`), **not** `ops restart` (`docker compose restart` reuses the old
environment, so the stale domain survives). Caddy provisions the new cert on the
first request. No rebuild.

## Reuse for another project

Resource names derive from a single `APP_NAME`. To stand up a different app:

1. Edit `deploy/app.env` (`APP_NAME`, `GHCR_OWNER`) and the image tag in
   `.github/workflows/deploy.yml`.
2. On the box: `APP_NAME=foo GHCR_OWNER=myorg bash setup-on-vps.sh https://foo.example.com`.

Everything — `/opt/<APP_NAME>`, `<APP_NAME>-app`/`-postgres`/`-caddy`,
`<APP_NAME>_pg_data`/`_media`, the DB, and the image — follows `APP_NAME`. The
`ops` command name stays the same on every box.

## First-time setup

One script run on the box — see [`setup/`](setup/README.md): `setup-on-vps.sh`
installs Docker, writes the app files + generated secrets, creates the restricted
deploy key, and prints the two values to paste into the GitHub web UI.

## Day-to-day — on the VPS with `ops`

Ops run on the VPS (no Mac needed). SSH in and:

| Task                   | Command              |
| ---------------------- | -------------------- |
| Deploy a version       | `ops redeploy 1.0.1` |
| Roll back (last good)  | `ops rollback`       |
| Roll back to a version | `ops rollback 1.0.0` |
| Restart                | `ops restart`        |
| Logs                   | `ops logs`           |
| Status                 | `ops status`         |
| Backup now             | `ops backup`         |
| Restore                | `ops restore`        |
| Everything             | `ops help`           |

Normally you release through CI (push a `prd-X.Y.Z` branch); `ops redeploy`/`rollback`
on the box are for recovery and manual control.

## Mac-side helpers (need the repo)

- `sync.sh <host> [app-name]` — ship the compose file, Caddyfile, backup/restore
  scripts, and `ops` to a VPS. `app-name` defaults to `deploy/app.env`'s `APP_NAME`
  (prod → `/opt/app`); pass it to target another env's box, e.g. the UAT box:
  `./sync.sh <uat-host> app-uat` → `/opt/app-uat`.

  > **IMPORTANT — host scripts do NOT ship with the image.** CI builds and deploys
  > only the app image; the host-side scripts (`ops`, `backup.sh`, `restore.sh`,
  > `deploy-trigger`, `docker-compose.yml`, `Caddyfile`) reach the box ONLY via this
  > script. So **any change under `deploy/` must be followed by `sync.sh` to every
  > live box** (UAT _and_ prod) — otherwise the box silently keeps running the old
  > scripts. (The CI build emits a `::warning::` when a push changes `deploy/`, as a
  > reminder.) Syncing the compose file or Caddyfile also needs `ops restart` on the
  > box to take effect; the scripts take effect on next use.

- `build-and-ship.sh <host> <url>` — offline fallback: build the image on your Mac
  and ship it over SSH, for when CI / GHCR is unavailable.

## Backups

Both the daily cron (03:00) and the pre-deploy snapshot run `backup.sh` into
`/opt/<APP_NAME>/backups/` — a `pg_dump -Fc` custom-format DB dump (restore with
`pg_restore`) plus a gzip tar of the media volume. Two classes, named and pruned
**separately** (7 newest each), so a launch day's deploy snapshots never evict the
daily history:

|                | filename                           | from                                       |
| -------------- | ---------------------------------- | ------------------------------------------ |
| daily / manual | `db-<TS>.dump`                     | cron / `ops backup`                        |
| pre-deploy     | `db-predeploy-<version>-<TS>.dump` | `ops redeploy` (first deploy of a version) |
| pre-restore    | `db-prerestore-<TS>.dump`          | `ops restore` (auto, before it overwrites) |

The version in a pre-deploy name says exactly which deploy it is the "before"
snapshot of — so when a rollback crosses a destructive schema change, restore the
`predeploy-<that-version>` dump that pairs with it. `ops restore` with no args takes
the newest of either class; pass explicit paths to pick a specific one.

**Restore is undoable.** Before overwriting, `ops restore` auto-snapshots the current
DB + media as a `prerestore` dump. So a wrong restore can be undone (restore the
`prerestore` one back), and — the round trip — after rolling an old version forward
to latest again you can restore the `prerestore` dump to bring its data back. (Code
and schema round-trip freely; data only survives because this snapshot captured it.)

These backups sit on the **same disk** as the live data — fine for deploy/operator
mistakes, but not a disaster (VPS/disk loss takes both). Off-site copies (rsync to a
second box / rclone to object storage) are the recommended next step; not set up yet.

## Notes

- Secrets live only on the VPS (`/opt/<APP_NAME>/.env`) — never committed or shipped.
- Media is the `<APP_NAME>_media` named volume; `restore.sh` re-chowns it to uid
  1000 (the `bun` runtime user) after extracting, or uploads fail with EACCES.
- HTTPS: Caddy serves the `SITE_DOMAIN` from `.env` and auto-provisions a Let's
  Encrypt cert on first request (keep ports 80+443 open). UAT runs on the free
  `app-uat.duckdns.org` — the DuckDNS A record points at the VPS, set once in
  the DuckDNS dashboard (static IP, no updater cron). Changing domain is the one
  `SITE_DOMAIN` edit + recreate described under **Domain — one variable** above.
