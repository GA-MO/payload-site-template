# Stand up a production VPS

One script, run on the VPS. No `gh`, no operator machine, no repo on the server —
all GitHub config is done in the web UI.

## Before you start

- A VPS with root SSH access.
- **DNS**: point your domain's A record at the VPS IP.
- A GitHub **classic PAT with `read:packages`** (repo → can be created at
  Settings → Developer settings → Tokens) — for the VPS to pull the private image.

## Steps

1. Get `setup-on-vps.sh` onto the VPS (scp it, or paste it into a file), then run:

   ```sh
   bash setup-on-vps.sh https://app.example.com
   ```

   It installs Docker, writes the app files + generated secrets, creates a
   restricted deploy key, logs in to GHCR (paste your PAT when asked), and prints
   the two values to copy. (The site URL is written into the box `.env` as
   `SERVER_URL` and read at runtime — it is not a build/CI value.)

   Reuse for another project: `APP_NAME=foo GHCR_OWNER=myorg bash setup-on-vps.sh <url>`.

2. In the **GitHub web UI** → repo → Settings → Secrets and variables → Actions,
   add what the script printed:

   |        | name             | value                                 |
   | ------ | ---------------- | ------------------------------------- |
   | Secret | `VPS_HOST`       | the VPS IP                            |
   | Secret | `VPS_DEPLOY_KEY` | the printed private key (whole block) |

3. Release: push a branch named for the version — `git switch -c prd-1.0.0 &&
git push -u origin prd-1.0.0`. CI builds `ghcr…:1.0.0` and deploys it to the VPS.

That's it — from now on, pushing a `prd-X.Y.Z` branch builds that version and
deploys it. Push the same branch again to hot-fix that version line.

## Managing the server (no Mac needed)

Whoever maintains the box just SSHes in and runs `ops`:

```sh
ops redeploy 1.0.1   # deploy a version; health-check, dump logs + red on failure
ops rollback         # re-pin the last healthy version (or: ops rollback 1.0.0)
ops restart          # bounce the containers, no pull
ops status           # container status
ops logs             # follow the app logs
ops backup           # back up the DB + media now
ops restore          # restore from the latest backup
ops help             # list everything
```

It's installed at `/usr/local/bin/ops` by the bootstrap (and by `deploy/sync.sh`).

## Notes

- The script's embedded compose/Caddyfile/backup mirror `deploy/*` (the repo
  copies are canonical for the Makefile flow). The CI deploy only pulls the image;
  to change infra files later, edit them on the VPS or re-ship with `deploy/sync.sh <host>`.
- HTTPS: edit `/opt/app/Caddyfile` — swap `:80` for your domain — and
  `docker compose up -d`. Caddy auto-provisions the cert.
- Before a real launch: regenerate a clean migration baseline, set an email
  adapter, and add an **offsite** backup copy (R2/rclone) — `/opt/app/backups`
  is on the VPS only.
