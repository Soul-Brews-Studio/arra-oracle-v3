# Deploy Arra Oracle to DigitalOcean

Operator path for a small Arra HTTP node on a DigitalOcean Docker droplet, running the GHCR `:http`
image. This page covers prerequisites, provision, firewall, the token and client connection. Seeding,
backup, teardown and troubleshooting are in [DEPLOY-DIGITALOCEAN-OPS.md](DEPLOY-DIGITALOCEAN-OPS.md).
Container network, data and variables: [DOCKER-OPERATE.md](DOCKER-OPERATE.md).

The default target is a short-lived droplet in `sgp1`, size `s-1vcpu-2gb` (about USD $12/month if left
running). The image `ghcr.io/soul-brews-studio/arra-oracle-v3:http` is built from pushes to `alpha`; a manual `workflow_dispatch` run publishes the same tag from whatever ref it runs on.

## Prerequisites

- A DigitalOcean account with billing, [`doctl`](https://docs.digitalocean.com/reference/doctl/) installed
  and authenticated (`doctl auth init`, or `DIGITALOCEAN_ACCESS_TOKEN` in a non-interactive shell; the
  scripts never read or print it).
- An SSH key uploaded to DigitalOcean: `doctl compute ssh-key list` shows its id and fingerprint.
- Check the image exists and is multi-arch:
  `docker buildx imagetools inspect ghcr.io/soul-brews-studio/arra-oracle-v3:http`.

## Provision with `scripts/deploy-do.sh`

The script creates a droplet from the `docker-20-04` image, attaches a firewall, and runs the container.
`--allow-ip` (repeatable) and a token are required; `--dry-run` prints the plan and creates nothing.

```bash
export DO_SSH_KEY_FINGERPRINT=<ssh-key-id-or-fingerprint>
export ARRA_API_TOKEN="$(openssl rand -hex 24)"   # keep it; the script does not store it for you
MY_IP="$(curl -fsSL https://api.ipify.org)/32"

scripts/deploy-do.sh --dry-run --allow-ip "$MY_IP" --name arra-test
scripts/deploy-do.sh --allow-ip "$MY_IP" --name arra-test
```

Other options: `--token`, `--ssh-key`, `--region`, `--size`, `--name` (the firewall is `<name>-firewall`).
The script publishes the container on **port 80** of the droplet (`-p 80:47778`), allows SSH (22) and
port 80 from each `--allow-ip`, and runs:

```text
docker run -d --name arra -p 80:47778 -v arra-data:/data -e ORACLE_DATA_DIR=/data \
  -e ARRA_API_TOKEN=<token> --restart unless-stopped ghcr.io/soul-brews-studio/arra-oracle-v3:http
```

It prints the public IP and `ORACLE_API=http://<ip>`. The image sets `ORACLE_HOST=0.0.0.0`, so no
`ORACLE_HOST` is passed. The token is in the droplet's `docker inspect` output and in the SSH command
line the script runs: treat the droplet as holding it.

### Manual fallback with doctl

Use this to inspect each step. It publishes `47778` (not 80) and keeps data in a named volume.

```bash
export DROPLET_NAME=arra-test DO_REGION=sgp1 DO_SIZE=s-1vcpu-2gb
export DO_SSH_KEY_ID=<ssh-key-id-or-fingerprint>
export ALLOW_FROM="$(curl -fsSL https://api.ipify.org)/32"
export ARRA_API_TOKEN="$(openssl rand -hex 24)"

doctl compute droplet create "$DROPLET_NAME" --region "$DO_REGION" --size "$DO_SIZE" \
  --image docker-20-04 --ssh-keys "$DO_SSH_KEY_ID" --wait
DROPLET_ID=$(doctl compute droplet list --format ID,Name --no-header | awk -v n="$DROPLET_NAME" '$2==n {print $1; exit}')
DROPLET_IP=$(doctl compute droplet get "$DROPLET_ID" --format PublicIPv4 --no-header)

doctl compute firewall create --name "${DROPLET_NAME}-firewall" --droplet-ids "$DROPLET_ID" \
  --inbound-rules "protocol:tcp,ports:22,address:${ALLOW_FROM} protocol:tcp,ports:47778,address:${ALLOW_FROM}" \
  --outbound-rules "protocol:tcp,ports:all,address:0.0.0.0/0"

ssh root@"$DROPLET_IP" "docker run -d --name arra -p 47778:47778 -v arra-data:/data \
  -e ORACLE_DATA_DIR=/data -e ARRA_API_TOKEN=$ARRA_API_TOKEN --restart unless-stopped \
  ghcr.io/soul-brews-studio/arra-oracle-v3:http"
curl -sf "http://$DROPLET_IP:47778/api/health"
```

## Security model

1. **Firewall allowlist.** SSH and the HTTP port are open only to your CIDR. This is the primary guard.
2. **`ARRA_API_TOKEN`.** When set, every `/api/*` request except `/api/health`, `/api/docs` and
   `/api/connect` needs `Authorization: Bearer <token>` (`src/server/api-token-auth.ts`), and the same
   token is the master token for admin routes. Without it the API is open to whoever passes the firewall.
   Per-space tokens (`ORACLE_TENANT_TOKENS`), private spaces and admin logins: see
   [DOCKER-OPERATE.md](DOCKER-OPERATE.md#tokens-and-operator-variables).

This is plain HTTP: the bearer token crosses the network in clear text. For anything beyond a test
droplet, put TLS in front (a reverse proxy, or Tailscale) or use an SSH tunnel.

## Connect a client

```bash
export ORACLE_API="http://$DROPLET_IP"        # port 80 with the script; http://$DROPLET_IP:47778 for the manual run
arra health                                   # /api/health is open; see the note below for protected commands
```

Named targets live in `.arra/config.json` (project) or the global config file, not in a command:
`{"targets": {"test": "http://<droplet-ip>"}, "default": "test"}`; then `arra --at test health`.
`arra config use <name>` sets the global default and `arra config show` prints the resolved target.
The CLI sends `ARRA_API_TOKEN` only to a loopback base [`cli/src/lib/api.ts`, #3383], so against the
droplet's public IP every protected command gets 401. Use `curl` with the bearer, or the tunnel below.
Plain `curl` works:

```bash
curl -sf -H "Authorization: Bearer $ARRA_API_TOKEN" "$ORACLE_API/api/stats"
```

To use the CLI with the token, tunnel so the base is loopback: `ssh -L 47778:127.0.0.1:80 root@"$DROPLET_IP"`
(the script publishes `-p 80:47778` on all droplet interfaces, loopback included; use `:47778` for the manual run),
then `ORACLE_API=http://127.0.0.1:47778 arra stats`.
