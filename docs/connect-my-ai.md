# Connect my AI

Everyone in a company can join its knowledge and memory in one click: Studio > Connect mints **one MCP token per person** (never one token shared
with every visitor), read-only by default, listed and revocable by an admin.

## How a person joins

1. Open Studio through `tailscale serve` (the server listens on `127.0.0.1`). Tailscale adds `Tailscale-User-Login` / `Tailscale-User-Name`.
2. Studio > **Connect** shows who you are and the company space. **Connect my AI** mints `arra_m_...` (shown once, only its sha256 is kept).
3. The page prints ready setups built on the server's own origin + `/mcp`: Claude Code, Codex, Cursor and Claude Desktop.

Someone Tailscale cannot identify (a node shared in from another tailnet) opens an **invite link** (`/connect?invite=<code>`), types a name, and
gets the same token. An invite is one use, valid 7 days by default (1 to 90).

## Rules

| Rule | Where |
|---|---|
| The Tailscale headers count only when the socket peer is loopback (the proxy), never with `ARRA_TRUST_TAILSCALE_IDENTITY=0`, never on a request that carries Cloudflare marks, and only on a `Host` that is loopback, `*.ts.net`, a tailnet address or in `ARRA_TRUSTED_HOSTS` (a page in a tailnet user's browser cannot fake that; see `docs/admin-trust.md`) | `src/connect/identity.ts`, `src/connect/trusted-host.ts` |
| A POST to `/api/connect/*` must be `application/json` and not cross-site: refused (403) when `Sec-Fetch-Site` is not `same-origin`/`none`, or with no such header when `Origin` is not this host. Identity is ambient, so without this any web page a tailnet user opens could mint (and so rotate) their token | `src/routes/connect/model.ts` |
| One live token per login per company space: a second mint revokes the first and keeps the scope an admin granted | `src/connect/store.ts` |
| An admin's revoke of ANOTHER person blocks that login in that space (`member_blocks`, migration 0059): their next mint, with or without an invite, is a 403 `An admin removed your access to this space`, and the invite stays unspent. A person revoking their own token is never blocked. A block is per space and lasts until an admin unblocks | `src/connect/blocks.ts`, `src/routes/connect/token-mint.ts` |
| The token is pinned to its space (`X-Oracle-Tenant`, default `default`): a header or a tenant argument cannot widen it | `src/mcp/member-policy.ts`, `src/mcp/server.ts` |
| A space is created by an admin (#3388): a mint or a new invite under a space this server does not know is a 403 for anyone else (using an invite code is not: the invite names its own space), and a member token whose space does not exist reads but runs no tool that writes, and a read-only tool stores nothing for it through the plugin host | `src/middleware/space-create.ts`, `src/mcp/space-create.ts` |
| Scope `read` (default) reaches only tools whose registry entry says `readOnly: true`; a plugin tool that does not say so counts as a write | `src/mcp/member-policy.ts` |
| Scope and revocation are read on every request, so an admin's change reaches a running session at once | `src/mcp/http-auth.ts` |
| The master token (`ORACLE_MCP_HTTP_TOKEN` / `ARRA_API_TOKEN`) and paired-oracle tokens behave as before | `src/mcp/http-auth.ts` |

## Admin

An admin is the holder of the master token (Bearer) or a login in `ARRA_ADMIN_LOGINS` (comma list, case-insensitive).
A listed login is an admin for these routes and for the store-admin gate only. It is not a pass at the `ARRA_API_TOKEN` layer:
with that variable set, every other `/api` path needs the Bearer, for an admin login too (`docs/admin-trust.md`).

| Route | What |
|---|---|
| `GET /api/connect/me` | who I am, admin or not, the space, my tokens (ids and dates, never a secret) |
| `POST /api/connect/token` `{invite?, name?}` | mint my token in the current space (401 with neither identity nor a valid invite). Without an invite, from Studio's own page only: a login alone, as a script or a link carries it, is a 403 |
| `GET /api/connect/members` | the space's tokens, each with `blocked`, and `blocked: [{login, blocked_at, blocked_by}]` (admin) |
| `POST /api/connect/members/:id/revoke` | revoke (admin: any in the space; anyone: their own, by Tailscale login from Studio's own page or by sending the token itself as Bearer, which is how an invite member does it). `{revoked, id, blocked}`: `blocked` is true when an admin removed another person |
| `POST /api/connect/members/:id/unblock` | lift the block on the login that token id belongs to (any of their ids, revoked ones too), so they may connect again (admin) |
| `POST /api/connect/members/:id/scope` `{scope}` | `read` or `write` (admin) |
| `POST /api/connect/invites` `{scope?, days?}` | a one-time link, `{code, url}` (admin) |

`/api/connect/*` is open to the `ARRA_API_TOKEN` and `ARRA_API_KEY` gates on purpose: a person with no token yet must reach it, and each route checks who
is asking. Every other `/api` path stays behind them. A member token passes the `ARRA_API_KEY` gate on `/mcp` only.

## Environment

| Variable | Meaning |
|---|---|
| `ARRA_ADMIN_LOGINS` | comma list of Tailscale logins that are admins (the store-admin gate and the admin routes here; never a substitute for the `ARRA_API_TOKEN` Bearer) |
| `ARRA_CONNECT_SPACES` | comma list of spaces a person may join by themselves; unset = every space. Set it on a machine that holds spaces people must not join (admins and invite links are not limited) |
| `ARRA_TRUST_TAILSCALE_IDENTITY` | `0` switches the identity headers off (default on) |
| `ARRA_TRUSTED_HOSTS` | comma list of extra host names (exact, no port) on which the identity headers count: a MagicDNS short name (one of 3 characters or fewer needs its port in the URL), a custom domain. Loopback, `*.ts.net` and tailnet addresses always count |

An admin's revoke of another person is a block: Tailscale still identifies them, but **Connect my AI** answers 403 until an admin presses
**Unblock** on their row (Studio `/connect`, members list). The block is on the login in one space; the same person may still join another space
that is open to them. An invite member's login is made per invite, so a block keeps out that login only: they are gone once their token is
revoked, as the invite is spent, unless an admin hands them a new invite. To remove someone from every space, take them off the tailnet (or the
share) and out of `ARRA_ADMIN_LOGINS`.

Identity trust assumes `tailscale serve` is the **only** loopback proxy in front of the server. The server cannot tell another proxy on the same
machine (nginx, caddy, ngrok) from it, and one that forwards client headers would let a remote client send `Tailscale-User-Login` and become any
login, an `ARRA_ADMIN_LOGINS` admin included. Only Cloudflare's marks (`cf-connecting-ip`, `cf-ray`) are recognised and ignored. If you put such a
proxy in front, set `ARRA_TRUST_TAILSCALE_IDENTITY=0` (invites and the master token still work).

Limit: any process on the server's own machine can send those headers, as it can talk to the server at all: for identity and
for the store-admin gate it is trusted like the relay. That is why the `ARRA_API_TOKEN` layer accepts no login, only the token. Tenant names are not secret: unless
`ORACLE_TENANT_TOKENS` is set, an identified person can mint a token for any space name.

A space listed in `ORACLE_PRIVATE_SPACES` takes no invite and no token here, for an admin too (`docs/private-spaces.md`).
