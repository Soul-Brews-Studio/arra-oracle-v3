# Who may administer the store, and what is trusted

Updated for #3388, on top of the #3383 store-admin gate (`src/server/store-admin.ts`). One decision, `storeAdminDenied(request)`,
answers "may this caller change the whole store?" for every route below.

## Who is an admin

1. The master token as Bearer: `ORACLE_MCP_HTTP_TOKEN`, or `ARRA_API_KEY`. `ARRA_API_TOKEN` is the master token only when
   `ORACLE_MCP_HTTP_TOKEN` is unset (`src/mcp/http-auth.ts`). The table with both: [server-wide-writes.md](./server-wide-writes.md), "Which token".
2. A Tailscale login listed in `ARRA_ADMIN_LOGINS`. The login rides on every browser request, so it counts for
   nothing on a request from another site's page, reads included. A read with neither `Origin` nor `Sec-Fetch-Site` counts.
   A write counts only with the marks of Studio's own page, which a program can type as well: [server-wide-writes.md](./server-wide-writes.md), "A write by a
   login". Beside one space's credential, sent as a Bearer or as `X-API-Key`, it counts for nothing; the token of the space picked in Studio
   (`X-Oracle-Tenant-Token`) leaves it as it is. Anything else sends the master token.
3. Open local mode: no token, key, admin login, tenant credential or private space is configured (a password does not count), and the caller is on this machine: a known loopback peer, no
   header of a relay (`tailscale-*`, `x-forwarded-for`, `x-forwarded-host`, `forwarded`, `x-real-ip`, `via`, `cf-*`), and a loopback `Host`
   header (`localhost`, `127.x`, `[::1]`). A DNS-rebound page keeps its own host name in `Host`, so it is not the owner (#3388).
   A request with no `Host` at all (an in-process call, never a browser) is not refused for that. `Host: 0.0.0.0` is not loopback and does not count as local; use `localhost` or `127.0.0.1`.
   A write must not be cross-site here either (403): there is no credential to tell the owner from a page the owner has open.
4. Anything else: a member, peer, tenant-token or tenant-API-key credential belongs to one space and is a 403.

## Routes behind the gate (writes only; every read keeps its old rule)

| Area | Routes |
|---|---|
| vector, indexer, tenants (#3383) | see `src/routes/vector/index.ts`, `src/routes/indexer/index.ts`, `src/routes/tenants/index.ts` |
| settings | `POST /api/settings/`, `PUT /api/settings/tools`, `POST /api/settings/tools/toggle` (`src/routes/settings/index.ts`) |
| menu, tiers, content types | every write that all spaces see: [server-wide-writes.md](./server-wide-writes.md), also for the rule on pages of another site |
| plugins | `POST install, uninstall, catalog-switch, catalog/:name, indexes, indexes/action`, `PUT indexes/default`, `DELETE indexes/:name`, `PATCH :name/state`, `POST :name/toggle` (`src/routes/plugins/index.ts`) |
| passkeys: the master token, no login | `POST /api/auth/passkey/register/options` and `/verify` (or a setup code), `DELETE /api/auth/passkeys/:id` |

Why passkeys: the file is one per store, and a passkey sign-in gives a session in whichever space the request names. So neither a login nor a session is
enough, whatever is locked (`passkeyRefusal`, `src/routes/auth/passkey-model.ts`). Adding one takes the master token or a live setup code, asked in both steps;
the code goes only to a direct localhost request that no other site's page sent, and works from any Studio. Removing one takes the master token. While the
sign-in is off the person at the machine adds without a code, and removes where the server holds no credential at all. The list and the sign-in itself are open.
Passkeys made before a sign-in is switched on open it too: Settings and the answer of `POST /api/settings/` list them at that moment, so look at the list.

`POST /api/settings/` writes the password, auth switch and locale of the space the request names: a named space's own token, API key or sign-in (where its lock is on) opens it, anything else needs an admin.

Over `/mcp` the same writes run in-process and the HTTP gate never sees them, so `src/mcp/member-policy.ts` refuses them to every
member token (read or write scope): `oracle_plugin_index` (not `list`), `oracle_tools` (not `list`), `oracle_plugin_set` with
`enabled`, `config` or `reset`, `oracle_plugin_switch`, `oracle_plugin_install`, `oracle_plugin_uninstall`, `oracle_menu_set`, `oracle_tier_set`, `oracle_type_set`, `oracle_tier_resolve` with `dry_run: false`, `oracle_vault` but for `search`, `read` and `snapshot_list`, and all of `oracle_hub`. A paired oracle never
sees them (no federation interface). An index's `tokenEnv` names a variable
`ARRA_PLUGIN_INDEX_TOKEN_<NAME>` and no other, when it is added and when the index loads.

## Plugin routes for the owner only

Some plugin routes are for the owner of the server: `src/plugins/master-only.ts` lists them by method and path, and a plugin marks its own with `"masterOnly": true`. Of the plugins we publish every route, a `GET` too, every plugin server and every tool is closed unless `src/plugins/open-routes.ts` names it as open with the reason. The lists go by path, by tool name and by the handler a tool shares with a closed route, so a copy of such a plugin under another name keeps them closed. A copy with other paths (its own `/api/plugins/<name>/` prefix, say), other tool names or a server of its own is a plugin core does not know, and says `"masterOnly": true` itself where that is meant: a plugin core does not know follows its own `plugin.json`, a route that says nothing is open, and the log names it at load. What "we publish" is a list of names in that file, held against the manifests by a test: a published plugin with nothing said about a route is closed and the log names that too. A plugin we publish after this version of arra was made is, to this version, one it does not know. `masterOnlyFailure` (`src/plugins/route-guard.ts`) guards reads as well as writes:

- The master token (point 1 above) opens all of them. Open local mode does not count: with no master token on the server nobody gets
  anything done here, and the refusal says to set `ORACLE_MCP_HTTP_TOKEN`.
- A login of `ARRA_ADMIN_LOGINS` opens these reads, by name (`LOGIN_READS`), and no others: `GET /api/plugins/skills/list`, `get`, `file`, `search`;
  `GET /api/plugins/signal/status`; `GET /api/plugins/oracle-dig` (needs oracle-dig 1.1.1); `GET /api/indexer-daemon/jobs`; `GET /api/memory/stats`.
  They answer for the space the request names, and for the default space when it names none; a private or token-protected space wants its own token as well.
  The skills belong to no space. The session pages (`/api/lens/*`), the fleet log (`/api/fleet-log/*`) and Signal's messages take the token. A route that is
  not named takes the token, also one a plugin marks itself. The request must come from a page of this Studio: `Sec-Fetch-Site: same-origin`, or an
  `Origin` or `Referer` of this `Host`, and it carries `X-Requested-With: arra-studio`, which Studio's own fetch adds: a picture or a
  link in a note somebody else wrote is same-origin as well, and cannot say it. A Studio page loaded before the update gets a 403 that says to reload.
- Why the line is there: "The trust boundary" below. A login may show what is recorded; it is not the key to a command. Studio sends no token, so its buttons
  for these acts (Skills: add, remove; Signal: messages, pairing code, join, what it offers, ask all, unpair) answer with that sentence: use the command line or MCP.
- On a machine where not every program is trusted, leave `ARRA_ADMIN_LOGINS` empty.
- **An installed plugin's page is trusted like Studio.** Install only a plugin you trust like Studio itself; the install step says so (Studio, the command line, `oracle_plugin_install`).
- Everything under `/api/export` takes the token, also a read. Studio's Export page therefore shows that sentence; export with `arra export` or the maw plugin where the token is set. `ORACLE_MCP_HTTP_TOKEN` is sent to a server on this machine only; `ARRA_API_TOKEN` goes to the server you name.
- `POST /api/ask` and `oracle_ask` take the token: they use the language model the owner set up. Studio's Ask
  page therefore shows that sentence; `arra-cli ask` sends the token where it is set and the server is on this machine.
- With `ORACLE_MCP_HTTP_TOKEN` and `ARRA_API_TOKEN` (or `ARRA_API_KEY`) both set, `ORACLE_MCP_HTTP_TOKEN` opens these routes and core's own. `ARRA_API_TOKEN` opens none of these plugin routes.
- Over `/mcp` a member and a paired oracle neither see nor call the tools that do the same (`src/mcp/owner-tools.ts`).
- What costs the owner money: switch on `ORACLE_INDEXER_ENQUEUE` with a paid embedder, or `ORACLE_CONSOLIDATION_LLM`, only where you trust everybody who may save a note.

## After the update

What to set, and what looks different:

- **Signal's helpers**: give `bin/chat-channel.ts` and `bin/chat-bridge.ts` the master token in `ARRA_TOKEN` where they start; without it they get a 401 and no message reaches the agent. With two tokens on the server that is the value of `ORACLE_MCP_HTTP_TOKEN`, not of `ARRA_API_TOKEN`. `chat-channel` says so on stderr only. Where the shell has a proxy, also set `NO_PROXY=127.0.0.1,localhost`.
- **Scripts, monitors and curl calls**: send `Authorization: Bearer <master token>` to every route in "Plugin routes for the owner only". Reads: `/api/watcher/status`, the `status` routes of relic and the vector plugins, `/api/memory/stats`, `/api/memory/recall`, `search`, `fanout`, `tiers` and `morning-tape`, `/api/fleet-log/*`, `/api/lens/*`, `/api/plugins/skills/*`, `/api/plugins/signal/*`, `/api/plugins/oracle-dig`, `/api/indexer-daemon/jobs` and `events`, `/api/export/*`. Writes: `/api/ask`, `/api/export/*`, `/api/watcher/start` and `stop`, `/api/indexer-daemon/index` and `drain`, relic `adopt` and the two `sync` routes, skills `add` and `remove`, signal `pair`, `unpair`, `fed` and `chat/send`, `POST /api/plugins/oracle-dig`.
- **Up or down**: `/api/health` needs no token. `/api/indexer-daemon/health` and `/api/memory/worker` need none where neither `ARRA_API_TOKEN` nor `ARRA_API_KEY` is set; else send that one, as to every `/api` route.
- **Studio with an admin login**: Skills, Dig, the status of Signal and the counts of Memory show for a login of `ARRA_ADMIN_LOGINS` through `tailscale serve`. Set it, or these pages show a refusal. A token alone does not open them, since Studio sends none; and once any credential is set, Studio's settings, switches and installs need that login as well ("Who is an admin", point 3).
- **Studio, what needs the token**: Sessions (the list, one session, the search), Fleet Log, Signal's messages, Ask, Export, the memory list with its search, and the buttons named above. The page says that it needs the master token. Use `arra-cli ask`, `arra export`, the command line or an MCP client (`oracle_session_list`, `oracle_session_get`, `oracle_session_search` for the sessions). The Memory page shows "Memories 0" beside the refusal: nothing is lost, the list was not read.
- **A Studio from another origin** (a hosted one, or the Vite port) does not open the login reads: open the Studio the server serves itself. Reload a page that was open during the update.
- **Dig**: update the plugin to 1.1.1; Studio's Dig page needs it.
- **Members and paired oracles**: `oracle_ask`, `oracle_skills` and the other tools for the owner are not in their list over `/mcp`; the owner's client has them.
- **The maw plugins**: install `tools/maw-plugin` and `tools/maw-plugin-arra` again; their version number did not change.

## Creating a space is an admin act (#3388)

A space exists on a server when it has an `ORACLE_TENANT_TOKENS` entry, an `ORACLE_TENANT_API_KEYS` entry, an `ORACLE_PRIVATE_SPACES`
entry, or a row in `tenants` (`src/middleware/named-spaces.ts`). The row is made by `POST /api/tenants` (admin only), or by the
database itself the first time a note is stored under a new id. That second way was open to every caller: one write under a made-up
`X-Oracle-Tenant` created the space, and the default space then stops reading and indexing the projects that name owns.

Now a write under a space this server does not know needs an admin (`src/middleware/space-create.ts`, the `space-create` entry of the
fetch chain):

| Request | Caller | Answer |
|---|---|---|
| Any `POST`, `PUT`, `PATCH`, `DELETE` under an unknown space | not an admin | 403 `space "<id>" does not exist on this server; an admin creates it`, nothing stored |
| The same | an admin (the three kinds above) | as before: the write runs and the row is made |
| `GET`, `HEAD` under an unknown space | anyone | as before: 200 and empty, no row made (search, audit and access logs still take their rows) |
| A `POST` that only reads, under an unknown space | anyone | as before: `POST /api/tiers/resolve` unless `dry_run` is `false` |
| `POST /api/auth/login`, `POST /api/auth/logout` under an unknown space | anyone | as before: nothing is stored, and a browser with a stale space id can still sign out |
| `POST /api/connect/token` with an invite code, under an unknown space | anyone | as before: the invite names its own space. Without a code it is a 403 (the token would be for the header's space) |
| A write the auth layer refuses anyway (no or wrong `ARRA_API_KEY` / `ARRA_API_TOKEN` on a protected path, no master token on `/mcp`) | not an admin | that layer's 401, the same for every space id |
| A write under `default`, or with no tenant header | anyone | as before |
| A write under a space that exists, with its token where it has one | anyone | as before |

- The id is compared lowercased: `Cedar` is `cedar`.
- When the list of spaces cannot be read in full (a token or key config that does not parse, a `tenants` table that cannot be read),
  every non-admin write under a named space is refused.
- A single-user server (no credential configured) is in open local mode: the person on the machine is the admin, so
  `curl -X POST localhost:47778/api/v1/tenants -d '{"id":"team"}'` makes the first space, and a local write under a new id still
  makes one too. A page from another site, or a caller on the network, cannot.
- `/mcp`: the master token is the admin. A member token is pinned to its space and is never an admin: when that space does not exist
  (an invite made for a space nobody created) it reads, and every tool that is not read-only is refused until an admin creates the
  space (`src/mcp/space-create.ts`). A paired oracle writes this server's own space, which the operator's `ORACLE_TENANT_ID` names.
- The stdio MCP server and the indexer CLI (`ORACLE_TENANT`, `ORACLE_TENANT_ID`) have no HTTP request: they are the operator's own
  processes and are not gated. When the stdio server proxies to the HTTP server, that hop is gated like any request: it passes with the
  master token the process holds, or on an open local server.
- `POST /api/indexer/vaults/ingest` names a space in its body: a space with no `tenants` row is a 400 `Unknown space` for an admin, and the 401 or 403 of
  every other space for anybody else.
- The 403 comes from the fetch layer, before the app layer, and carries the CORS headers of an allow-listed origin. A caller with
  no credential does not learn from it which ids exist: where `api-key-auth`, `api-token` or the bearer check of `/mcp` answers 401
  anyway, the gate lets the request on and that 401 is the same for every id. The 403 is for a caller the server would otherwise
  serve: an open path, an open server, or a credential that is not an admin's. Each 403 leaves one log line (method, path, space id,
  reason; never the body) (`src/middleware/space-create-refused.ts`); the app's request log sits after this layer.
- The list of POSTs that only read is exact paths (`src/middleware/space-create-reads.ts`); the body is read (up to 64 KB, JSON only)
  where it decides, and any doubt is a 403. Every other method but `GET`, `HEAD`, `OPTIONS` counts as a write, also when the route
  happens to change nothing. A plugin's own `POST` route is always a write here, whatever its body asks for (`POST /api/plugins/arra`).
- A plugin may store on a read: a `GET` route (it answers `HEAD` too), or an MCP tool marked `readOnly`. Each request the gate lets on
  for a caller who is not an admin, under a space that does not exist, runs marked (`src/middleware/space-create-context.ts`), and so
  does a member's tool call. Inside the mark `host.documents.put`, `host.documents.learn`, `host.documents.index` and `host.traces.put`
  throw before they write, so no row is made. Limit: the mark is read by the plugin host only. A plugin that declares `host.write: ["db"]`
  and inserts into core tables itself is not stopped by it; such a plugin is installed by an admin and runs with the server's rights.

## What Studio shows, and a Studio served from another origin

`GET /api/connect/me` answers `storeAdmin`: would a store-wide write from this caller pass the gate? The server runs the same check as
for a POST, with the request's own `Origin`, `Sec-Fetch-Site`, `Host` and credentials (`src/routes/connect/me.ts`). Studio shows its
admin controls on `storeAdmin` alone (`frontend/src/hooks/useIsAdmin.ts`). `isAdmin` and `identity` count a login only on a page of this server.
`storeAdmin` covers this gate only: on a server with `ARRA_API_TOKEN` or `ARRA_API_KEY` set, a request must also carry that Bearer or `ORACLE_MCP_HTTP_TOKEN`,
and Studio sends none, so a write answers 401 even where `storeAdmin` is true (see "The `ARRA_API_TOKEN` layer").

A write is not cross-site when `Sec-Fetch-Site` is `same-origin` or `none`, or, with no such header, when `Origin` is this `Host`
(`src/connect/cross-site.ts`). So:

| Where Studio is served from | `storeAdmin` | Store-wide writes |
|---|---|---|
| The box itself, on loopback (`http://localhost:47778`), open local mode or an admin | true | pass |
| The box itself, through `tailscale serve` (`https://box.<tailnet>.ts.net:47778`), an admin login | true | pass |
| Another origin: a hosted Studio, or the Vite dev port, pointed at the box | false | 403 |
| No browser (CLI, curl: no `Origin`, no `Sec-Fetch-Site`) on this machine, open local mode | true | pass |

A Studio served from another origin can read a box, but a Tailscale login does not count there: `identity` is null, `isAdmin` is false,
and what only an admin or the owner may read is refused through `tailscale serve` (`/api/arra/*`, `/api/connect/members`, the vector
export, the audit across all spaces, the plugin routes for the owner). The space picker then offers the default space. The store-wide admin controls are hidden there,
and the writes behind this gate are refused. To install plugins, change settings or switch tools, open the Studio the box serves itself. A master token in `Authorization` is not
ambient and is not subject to the cross-site check, but Studio sends no Bearer.

When the gate refuses a request (401 or 403) whose `Origin` is on the CORS allow-list (`src/middleware/cors.ts`), the answer carries the
same CORS headers as any allowed answer on that route, so the page can read the status and the message instead of a bare network error.
The allow-list is not wider for it, and any other `Origin` gets no `Access-Control-*` header (`src/server/store-admin-gate.ts`).

## `/api/arra/*`

The owner is a loopback caller that no proxy relayed. A loopback request that carries any `tailscale-*` or `cf-*` header, `x-forwarded-for`,
`x-forwarded-host`, `forwarded`, `x-real-ip` or `via` came through `tailscale serve`, Funnel or another proxy (`isRelayed`, `src/server/store-admin.ts`): it
is the owner only as an admin. A read counts for the login as it is, unless a page of another site sent it. No other `x-forwarded-*` header is a relay mark.
A write there, `GET /api/arra/discover` (the server asks other machines for it) and `PATCH /api/doc/:id` take the master token or an admin login from Studio's own page (`src/server/owner-write.ts`), from this machine too; only a server without any credential takes them from the person at the machine. The other reads, also those of `POST /api/arra/vault` and `/hub` (`src/arra/read-actions.ts`), need no token on this machine. An MCP process over stdio is the owner.

## The trust boundary of `tailscale-user-login` (not changed, by design)

`tailscale serve` connects to this server from 127.0.0.1 and adds `Tailscale-User-Login`. The server cannot tell that header
from one a local process types itself:

- `tailscale whois` answers for a tailnet address; the peer here is loopback, so there is nothing to look up.
- A shared secret header would need `tailscale serve` to add it to what it forwards; we found no such option, so any secret
  would sit in the same process environment the attacker already reads.

So for the store-admin gate a process on this machine is trusted like the relay: it can send the login header itself, and with a
listed login it is an admin there. The same holds for a program on another machine whose requests arrive through the relay with an admin's
login: it types the marks of Studio's page itself. Admin-by-login is as strong as "every program on this machine, and on every machine that carries an
admin's login, is trusted"; open local mode assumes the first half. Do not run untrusted code or untrusted containers with host networking on a box that uses
`ARRA_ADMIN_LOGINS`. A master token in `Authorization` has no such limit: use it where that matters. On a shared machine set
`ARRA_API_TOKEN`: that layer takes no login (see below), so a local process without the token stops there, but at `/api/connect`: a typed admin's login makes an invite there, and the member token it gives reads and writes notes over `/mcp`.

## The Host a login must arrive on

A web page open in the owner's browser is a loopback peer as well, and a same-origin `fetch` may set `tailscale-user-login` itself.
What a page cannot choose is `Host`: it stays the name the page was loaded from. So `tailscaleIdentity` (`src/connect/identity.ts`,
rule in `src/connect/trusted-host.ts`) reads the identity headers only when `Host` is one of:

- loopback: `localhost`, `127.x`, `[::1]`;
- a `*.ts.net` name (MagicDNS, the `tailscale serve` certificate name);
- a tailnet address: `100.64.0.0/10` or `fd7a:115c:a1e0::/48`;
- a name listed in `ARRA_TRUSTED_HOSTS` (comma separated, exact host names, no port, no wildcard). Use it for a MagicDNS short name
  (`http://oracle-box`) or a custom domain in front of `tailscale serve`. A name of 3 characters or fewer (`http://box`) works only
  with its port in the URL (`http://box:47778`): without one the server answers 400 on every route (`src/middleware/routed-path.ts`).

On any other `Host` the request is anonymous: no admin, no `/api/arra` owner, and `/api/connect/me` shows no login. A request with no `Host` at all (an in-process call, never a browser) is not refused for that; a `Host` that is present but
empty or blank is refused. A master token in `Authorization` does not depend on `Host`, on `/api/arra` as well (from this machine, or through the relay).

`tailscale serve` keeps the `Host` the client sent, port included: the server sees `box.<tailnet>.ts.net:<port>` over plain http
(TLS ends at the relay). Checked on a live box (2026-12-22) and pinned by `tests/http/admin-surface/admin-login-tailnet-host-port.test.ts`:
an admin login counts on that Host and on loopback, and on any other Host the request is anonymous (fail closed). To check a box,
run `curl -s https://box.<tailnet>.ts.net:47778/api/v1/connect/me` from another tailnet device (use the port `tailscale serve`
listens on): it should name your login. If it shows none, the name the request arrives on is not a trusted Host: add it to
`ARRA_TRUSTED_HOSTS`.

## Other reverse proxies in front of this server

Only `tailscale serve` overwrites `Tailscale-User-Login`. Any other proxy that connects from loopback and forwards client headers
(`ngrok`, `ssh -R`, nginx or Caddy without their own header rules, a Cloudflare tunnel with the `cf-*` headers stripped) lets a remote
caller type that header. With `ARRA_ADMIN_LOGINS` set, such a caller who knows an admin login is an admin for the store-admin
gate (not past the `ARRA_API_TOKEN` layer, which takes no login). The Host rule above does not stop this: a caller that is not a browser types `Host` as freely as any
other header, and some proxies rewrite it to the backend address anyway. On a box published that way: set
`ARRA_TRUST_TAILSCALE_IDENTITY=0` (logins are then ignored everywhere and only the Bearer counts), or make the proxy delete
`Tailscale-User-Login` and `Tailscale-User-Name` from what it forwards.

## The `ARRA_API_TOKEN` layer

When `ARRA_API_TOKEN` is set, `src/server/api-token-auth.ts` runs before every route: all of `/api/*` (and every plugin route)
except `/api/health`, `/api/docs` and `/api/connect` needs that Bearer, or `ORACLE_MCP_HTTP_TOKEN` where that is set too ([server-wide-writes.md](./server-wide-writes.md), "Which token"). Nothing else passes: no Bearer, or a wrong one, is a 401
whatever login header, `Host` or peer the request has.

`ARRA_ADMIN_LOGINS` does not apply here. It applies to the store-admin gate (`storeAdminDenied`) and the other admin checks
(`/api/arra` through the relay, the `/api/connect` admin routes). The reason is the trust boundary above: the server cannot tell
the relay's login header from one a process on the same machine sends, and the machine may be shared. A local process must not
get through this layer by sending a header, so the layer accepts only a token, which such a process does not have.

What this means for Studio: on a server with `ARRA_API_TOKEN`, Studio needs the token on every `/api` request, for an admin login
too. It is meant to be pasted once into a Settings field of the same kind as the Space token (`TenantTokenCard`, which keeps the
value in the browser and never shows it again). Studio does not have that field yet and sends no Bearer, so today its `/api` calls
on such a server answer 401 except the open roots; use the CLI or MCP with the token until the field exists.

## Clients

`tools/maw-plugin` and `tools/maw-plugin-arra` send `ARRA_API_KEY` and `ORACLE_MCP_HTTP_TOKEN` only to a server on this machine
(`localhost`, `127.x`, `[::1]`); `ARRA_API_TOKEN` still goes wherever `ORACLE_API` points. `arra-cli` sends any of the three to a server on this machine only.

A request of these clients that carries a token to a server on this machine does not go through the proxy of the shell (`HTTP_PROXY` and the like): the client adds that host to `NO_PROXY` for
its own process, and every process that runs plugins (the server, the stdio MCP server, `arra-cli`) does so at start. It follows a redirect on the same server only (`tokenFetch`, `src/arra/loopback-base.ts`).

## Open question for the lead: Studio on localhost once any credential is set

Open local mode ends as soon as any credential exists, and `ORACLE_PRIVATE_SPACES` alone counts. Studio never sends a Bearer, so
on such a box (without `ARRA_API_TOKEN`; with it see the section above) the owner at `http://localhost` is not an admin: settings save, plugin switches, install, index edits, MCP tool
switches and removing a passkey all answer 401 or 403 (adding one works there, with a setup code while the sign-in is on). Administration then
needs `ARRA_ADMIN_LOGINS` reached through `tailscale serve`, or the master token. A password session does not count (it is per space).
Option if wanted: treat a direct local caller (loopback peer, no relay headers, loopback Host, not cross-site) with a valid default-space
session as admin. It is not done here because it makes "every local process is trusted" true even with credentials configured.
