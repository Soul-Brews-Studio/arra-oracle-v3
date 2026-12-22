# Writes that every space sees, and writes from a page of another site

## For the owner of the server

The menu, the memory tiers and the content types are one for the whole server: every space reads the same list. Changing them asks for a
store admin ([admin-trust.md](./admin-trust.md), "Who is an admin"): the master token, a login of `ARRA_ADMIN_LOGINS` from this server's own
Studio, or, on a server without any credential, the person at the machine.

| Area | Routes |
|---|---|
| menu (`src/routes/menu/index.ts`) | every `POST`, `PUT`, `PATCH`, `DELETE` under `/api/menu` |
| tiers (`src/routes/tiers/index.ts`) | `PUT /api/tiers`, `PATCH /api/tiers/:key`, `POST /api/tiers/resolve` with `dry_run: false` |
| content types (`src/routes/content-types/index.ts`) | `PUT /api/content-types/:key` |

Reads are open as before, and so is the dry run of `POST /api/tiers/resolve`. `POST /api/tiers/move` and `POST /api/tiers/tool/:verb` work
on one note and are not in this list.

### What each client sends

| Client | Credential | Result on a server with credentials |
|---|---|---|
| Studio from the server itself, through `tailscale serve` | the login and Studio's mark | an admin's login saves; any other sees the reason on the page |
| a script or `arra-cli` through `tailscale serve` | the login alone | 403; send the master token |
| Studio on `http://localhost` | none | 401; use the admin login, the command line or MCP |
| Studio from another origin | none that counts | 401 |
| `arra-cli menu ...` | `ARRA_API_TOKEN`, `ARRA_API_KEY` or `ORACLE_MCP_HTTP_TOKEN` of its environment, to a server on this machine | saves with the master token |
| stdio MCP in front of a server (`ORACLE_HTTP_URL`) | the same three; `ORACLE_MCP_HTTP_TOKEN` to this machine only | saves with the master token; without one the answer says which variable to set |
| stdio MCP with its own database | none needed: it is the operator's process | saves |
| `/mcp` | the Bearer | the master token saves; a member token and a paired oracle are refused (`src/mcp/member-policy.ts`, `src/mcp/peer-policy.ts`) |

The tools are `oracle_menu_set`, `oracle_tier_set`, `oracle_type_set` and `oracle_tier_resolve` with `dry_run: false`. `oracle_vector_set` and
`oracle_vector_test` follow the same line: the operator's stdio process and the master token.

### The option `listedOrigins`

In open local mode (no credential of any kind on the server) a Studio served from another origin may save the menu, the tiers and the types
when its exact origin is on the CORS list (`ARRA_CORS_ORIGINS`, by default the hosted Studio and the local ports 3000 and 4321). It holds only for a request from the
machine itself: a loopback peer, a loopback `Host`, and none of the headers a relay adds (`tailscale-*`, `x-forwarded-for`, `x-forwarded-host`,
`forwarded`, `cf-*`). An `Origin` alone opens nothing. Once a credential is configured the option has no effect.

It is one constant, `WITH_LISTED_ORIGINS` in `src/server/store-admin.ts`; `{}` there closes it. The other admin routes (settings, plugins,
vector, index) do not use it.

## A write by a login

`tailscale serve` adds the login to every request that person's machines send. For a write on any admin route (settings, plugins, menu, tiers,
types, vector, index runs, tenants, `/api/arra`, Connect's admin buttons) the login therefore counts only when the request

- comes from a page of this server: `Sec-Fetch-Site: same-origin`, or without that header an `Origin` or `Referer` of this `Host`; and
- carries the mark `X-Requested-With: arra-studio`, which Studio's own `fetch` adds (`frontend/shared-ui/src/space.ts`).

Otherwise it is a 403 that says what to do. The mark is no secret and no proof: it stops accidents, links and scripts that do not mean it. A
program that wants to can type both headers. What must not depend on that takes the master token, which needs no page and no mark.
`src/server/login-writes.ts` holds the rule.

`arra-cli` and `maw arra` send `ORACLE_MCP_HTTP_TOKEN` and `ARRA_API_KEY` to a server on this machine only. For a server on another machine `maw arra`
sends `ARRA_API_TOKEN`: set it to that server's master token. `arra-cli` sends no token there and says so when it is refused: run it on that
machine with `ORACLE_MCP_HTTP_TOKEN` set, or use the Studio it serves, or `/mcp` with the token. A script sends `Authorization: Bearer <master token>`.

### What runs or sends something, or sets where text is sent

`RUNS_OR_SENDS` in the same file names, by method and path (all under `/api/`):

- index runs: `POST indexer/reindex`, `indexer/start`, `indexer/vaults/ingest`, `vector/index/start`;
- plugins: `POST plugins/install` and `uninstall`;
- vault, snapshots and hubs: `POST vault/sync`, `arra/snapshot/*`, `arra/sync`, `arra/share`, `arra/vault`, `arra/join`, `arra/hub`,
  `arra/hub/invite`, `arra/hub/revoke`, `arra/hubs/leave`, `arra/retire`, `GET arra/discover`;
- the embedding service that note and question text goes to: `PATCH vector/config`, `POST` and `PUT vector/config/:collection`,
  `POST vector/collections`, `vector/embedders/register`, `vector/providers/test`; and which one is used: `POST vector/config/:collection/primary`,
  `DELETE vector/config/:collection`, `vector/collections/:name`, `vector/embedders/:name` (another takes its place);
- `POST send`.

The reranker (`ORACLE_RERANKER_URL`), the language model (`ORACLE_ASK_LLM_URL`), the gateway (`oracle-gateway.json`) and a plugin's proxy target
(its `targetEnv`) have no route: they are set where the server starts.

A plugin's switch (`POST plugins/catalog/:name`, `catalog-switch`, `:name/toggle`, `PATCH plugins/:name/state`) goes by what it starts, read from the
plugins' `plugin.json` on the server (`src/catalog/turn-on.ts`). It belongs to the list when the change starts a plugin with code of its own: a
server, a start hook, API routes, MCP tools, a proxy, an embedder, a database, export formats or commands. That may be the plugin named, one of several in the
request (then nothing of the request is saved), or one that was waiting for it. A plugin that cannot be read counts as one with code. Switching
off, and switching on a built-in plugin or one that brings only pages, menu entries and texts, does not. A free-text setting of a plugin belongs to the list too, since it may
be an address; a number, a yes or no, and a choice from a list do not.

| `ARRA_RUNS_TAKE_TOKEN` | A login from Studio's own page | The master token |
|---|---|---|
| not set (default) | opens them | opens them |
| `1` | 403: the sentence names the master token | opens them |

The switch is about a login; who else a route lets in, such as a program on this machine on `/api/arra`, stays that route's own rule.
A plain request with only the login is refused in both. A space's own token still starts a run over that space's own projects, and a server
without any credential keeps working for the person at the machine.

## A write from a page of another site

`src/middleware/cross-site-writes.ts` answers 403 to every `POST`, `PUT`, `PATCH` and `DELETE` that a browser marks as sent by another site
(`Sec-Fetch-Site`, or without it an `Origin` that is not this `Host`), on core's routes and on every plugin's. Let on are:

- a request with neither header: the command line, curl, MCP clients, paired oracles and the hub's nodes;
- an origin on the CORS list, so a hosted Studio saves notes, traces and threads where the server's owner allows that origin. This gives the
  page no right of its own: the route still asks for whatever it asks of everybody, and a login does not count there;
- the server's own token as Bearer;
- `/mcp`: it takes a Bearer for every call, and desktop MCP clients send an `Origin` of their own. The list is `OPEN_TO_OTHER_SITES`, each entry with its reason.
