# DigitalOcean node: seed, back up, tear down

Second half of [DEPLOY-DIGITALOCEAN.md](DEPLOY-DIGITALOCEAN.md). The scripted deploy names the container
`arra` and the volume `arra-data`; adjust if you used other names.

## Seed data

### Option A: mine a notes folder

The image has no `src/` and no `bun run index`; the CLI inside it is `bun dist-cli/index.js`. Copy a notes
folder to the droplet, then mine it in a one-off container on the same volume. Stop the server first, or
use `docker exec` on the running one:

```bash
rsync -az ./notes/ root@"$DROPLET_IP":/opt/arra/notes/
ssh root@"$DROPLET_IP" 'docker run --rm -v arra-data:/data -v /opt/arra/notes:/notes:ro \
  ghcr.io/soul-brews-studio/arra-oracle-v3:http bun dist-cli/index.js mine /notes'
```

`arra mine` reads the folder itself (`.md`, `.mdx`, `.txt`), so the read-only mount is enough. The
ψ-only rule applies to reads by path, not to mining
([DOCKER-OPERATE.md](DOCKER-OPERATE.md#what-the-container-can-read)).

### Option B: move an existing data dir with `data export` / `data import`

Do not `rsync` a live `oracle.db`: it can miss the WAL file. Without `--include-vaults` the export leaves out `ψ/` and `all-vaults/`, which is where `oracle_learn` writes its markdown files, so pass it. Export on the source machine (reads only,
databases copied with `VACUUM INTO`, SHA-256 manifest), copy the export, import on the droplet:

```bash
# source machine, from a source checkout
bun run src/cli/index.ts data export ./arra-export --include-vaults --dry-run      # then again without --dry-run
rsync -az ./arra-export/ root@"$DROPLET_IP":/opt/arra/export/

# droplet: import into a folder that does not exist yet, then run the server on it
ssh root@"$DROPLET_IP" 'docker stop arra; docker rm arra; docker run --rm -v /opt/arra:/work \
  ghcr.io/soul-brews-studio/arra-oracle-v3:http bun dist-cli/index.js data import /work/export --to /work/data'
```

Then start the container with `-v /opt/arra/data:/data` instead of `-v arra-data:/data`. Import refuses a
non-empty target and edits nothing else. The container user is `bun`: if `/opt/arra` is root-owned the
import cannot write, so `chown` the folder to uid 1000 first. See
[DOCKER-OPERATE.md](DOCKER-OPERATE.md#back-up-and-move-the-volume) for flags (`--no-secrets`, `--include-vaults`).

## Teardown

Destroy test droplets to stop the cost. Real mode asks you to type the droplet name; `--yes` skips it.

```bash
scripts/destroy-do.sh --dry-run --name arra-test
scripts/destroy-do.sh --name arra-test
doctl compute droplet list --format ID,Name,PublicIPv4,Status
doctl compute firewall list --format ID,Name
```

The script deletes the droplet and the firewall `<name>-firewall`. Its default `--name` is `arra-oracle`.

## Troubleshooting

- **`curl /api/health` fails:** check the firewall allowlist (your IP may have changed), the droplet IP,
  and `ssh root@IP 'docker ps && docker logs arra'`. Use the published port: 80 with the script.
- **Port is open but nothing answers:** the container was started without the image's `ORACLE_HOST` (for
  example a custom image or `-e ORACLE_HOST=127.0.0.1`), so it listens on loopback inside the container.
- **`401 api_auth_required`:** resend `Authorization: Bearer $ARRA_API_TOKEN`; it must equal the value in
  the running container (`docker exec arra printenv` shows it: do not paste that into a ticket).
- **CLI points at localhost:** set `ORACLE_API`, or select a named target with `--at`.
- **Data gone after redeploy:** the container ran without `-v ...:/data`, so state sat in an anonymous volume.
