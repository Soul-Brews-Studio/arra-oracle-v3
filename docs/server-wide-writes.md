# Writes that every space sees, and writes from a page of another site

## For the owner of the server

The menu, the memory tiers and the content types are one for the whole server: every space reads the same list. Changing them asks for a
store admin ([admin-trust.md](./admin-trust.md), "Who is an admin"): the master token, a login of `ARRA_ADMIN_LOGINS` from this server's own
Studio, or, on a server without any credential, the person at the machine.

| Area | Routes |
|---|---|
| menu (`src/routes/menu/index.ts`) | every `POST`, `PUT`, `PATCH`, `DELETE` under `/api/menu` |
| tiers (`src/routes/tiers/index.ts`) | every write under `/api/tiers` but those below |
| content types (`src/routes/content-types/index.ts`) | every write under `/api/content-types` |
| spaces, compatibility (`src/routes/tenants/index.ts`, `src/routes/compat/index.ts`) | every write under `/api/tenants` and `/api/send` |

Reads are open. A write in these folders is the owner's unless the folder's `index.ts` names it as open; `tests/http/server-wide/routes-walk.test.ts`
walks all of them. Open are:

- the dry run of `POST /api/tiers/resolve`, which only counts. A page of another site gets 403 for it too, as for every `POST`;
- `POST /api/tiers/tool/:verb`, which saves one note, and `POST /api/tiers/move`, which moves one, but for a tier that paired oracles read (below);
- `POST /api/capture`: it answers `captured: false` with the names of the fields it was sent, and stores and sends nothing.

Putting a note into a tier that paired oracles read is the owner's (`src/server/note-sharing.ts`), over REST and `/mcp`: an existing note, whatever moves
it there (`tiers/move`, a `tier` or another file in `PUT /api/learn/:id`, a restore from the archive), and a new one whose writer names the tier (`tier`, a
tier's own tool, a folder with a rule, a `tier:` line in a handoff). A new note that names none goes to its type's own tier and is open to every writer, also
when that tier is shared; so is naming that same tier by hand.

### Which token

| Set on the server | `/api` takes | The owner's routes take |
|---|---|---|
| `ORACLE_MCP_HTTP_TOKEN` | no token asked | `ORACLE_MCP_HTTP_TOKEN` |
| `ARRA_API_TOKEN` | `ARRA_API_TOKEN` | `ARRA_API_TOKEN` |
| both, two values | either | `ORACLE_MCP_HTTP_TOKEN`; the refusal of the other one names it |
| `ARRA_API_KEY` beside them | the key and `ORACLE_MCP_HTTP_TOKEN`; with all three set only the latter passes both checks | the key too, where it reaches the route |

A value that is also the credential of one space (its tenant token or API key, a member's token, a paired oracle's) is that space's and never the
owner's: give the master token a value of its own. The refusal says so to whoever sends that value. A token of blanks is none.

Two credentials in one request: the master token decides. One space's credential sent as a Bearer or as `X-API-Key` takes the login beside it away. The
token of the space picked in Studio travels in a header of its own (`X-Oracle-Tenant-Token`): it opens that space and leaves the login as it is, so the
owner saves the menu with a private space picked. A Bearer this server does not know leaves the login as it is too.

### What each client sends

| Client | Credential | Result on a server with credentials |
|---|---|---|
| Studio from the server itself, through `tailscale serve` | the login | an admin's login saves; any other sees the reason on the page |
| a script or `arra-cli` through `tailscale serve` | the login alone | 403; send the master token |
| Studio on `http://localhost` | none | 401; use the admin login, the command line or MCP |
| Studio from another origin | none that counts | 401, or 403 where a login came along |
| `arra-cli`, `maw arra`, to a server on this machine | `ORACLE_MCP_HTTP_TOKEN` first for a route of the owner, else `ARRA_API_TOKEN`, `ARRA_API_KEY`, `ORACLE_MCP_HTTP_TOKEN` | saves with the master token |
| stdio MCP in front of a server (`ORACLE_HTTP_URL`) | the same order; `ORACLE_MCP_HTTP_TOKEN` to this machine only | saves with the master token; without one the answer says which variable to set |
| stdio MCP with its own database | none needed: it is the operator's process | saves |
| `/mcp` | the Bearer of each call, whoever opened the session | the master token saves; a member token and a paired oracle are refused (`src/mcp/member-policy.ts`, `src/mcp/peer-policy.ts`) |

The tools are `oracle_menu_set`, `oracle_tier_set`, `oracle_type_set` and `oracle_tier_resolve` with `dry_run: false`. `oracle_vector_set` and
`oracle_vector_test` follow the same line: the operator's stdio process and the master token. So does every route of the list below: `tests/unit/mcp/list-over-mcp.test.ts`
walks it through the tools. Four plugin tools take one thing more over `/mcp`, from the master token as well: `oracle_plugin_set` (with `enabled`, `config` or `reset`),
`oracle_plugin_switch`, `oracle_plugin_install` and `oracle_plugin_uninstall` are served there only when the server has `ARRA_MCP_ALLOW_PLUGIN_ADMIN=1`; without it use Studio or a stdio
client. `oracle_plugin_index` needs the token only. Of `oracle_vault` a member with a write token has
`search`, `read` and `snapshot_list`, with a read token nothing; of `oracle_hub` no member has anything.

### The option `listedOrigins`

In open local mode (no token, key, admin login, tenant credential or private space is configured) a Studio served from another origin may save the menu, the tiers and the types
when its exact origin is on the CORS list (`ARRA_CORS_ORIGINS`, by default the hosted Studio and the local ports 3000 and 4321). It holds only for a request from the
machine itself: a loopback peer, a loopback `Host`, and none of the headers a relay adds (`tailscale-*`, `x-forwarded-for`, `x-forwarded-host`,
`forwarded`, `x-real-ip`, `via`, `cf-*`). The password of a sign-in lock is none of these credentials: a server with only a password is still in open local mode. An `Origin` alone opens nothing. Once a credential is configured the option has no effect.

It is one constant, `WITH_LISTED_ORIGINS` in `src/server/store-admin.ts`; `{}` there closes it. The other admin routes (settings, plugins,
vector, index) do not use it.

## A write by a login

A write with a login on any admin route (settings, plugins, menu, tiers, types, vector, index runs, tenants, `/api/arra`, Connect's admin buttons, and there a new token without an invite and revoking one's own)
comes from a page of this server and is sent by Studio's own code. Any other is a 403 that says what to do, also one that came through the relay from
a page of another origin. What must not depend on a login takes the master token. `src/server/login-writes.ts` holds the rule.
A sign-in session, from a password or a passkey, opens its own space's lock and is never the owner of the server.

The server knows Studio's page by headers, `Sec-Fetch-Site` (or `Origin`, `Referer`) and `X-Requested-With: arra-studio`. A page of another site cannot send
them; a program can type them. So the rule stops other sites, and scripts and tools that only carry the login along; it does not stop a program written to
pass for Studio, on any machine whose requests arrive with an admin's login. `ARRA_RUNS_TAKE_TOKEN=1` puts the list below behind the master token for that
reason; the menu, the tiers, the types and the settings stay with the login.

A refusal names the command and the tool that send the token for that route, where there is one (`src/server/token-ways.ts`).

`arra-cli` and `maw arra` send `ORACLE_MCP_HTTP_TOKEN` and `ARRA_API_KEY` to a server on this machine only. For a server on another machine `maw arra`
sends `ARRA_API_TOKEN`: set it to that server's master token. `arra-cli` sends no token there and says so when it is refused: run it on that
machine with `ORACLE_MCP_HTTP_TOKEN` set, or use the Studio it serves, or `/mcp` with the token. A script sends `Authorization: Bearer <master token>`.

### What runs or sends something, or sets where text is sent

`RUNS_OR_SENDS` in the same file names, by method and path (all under `/api/`):

- index runs: `POST indexer/reindex`, `indexer/start`, `indexer/vaults/ingest`, `vector/index/start`;
- plugins: `POST plugins/install` and `uninstall`;
- the menu read from an address: `POST` and `DELETE menu/source`, `POST menu/reload`;
- vault, snapshots and hubs: `POST vault/sync`, `arra/snapshot/*`, `arra/sync`, `arra/share`, `arra/vault` and `arra/hub` but for their reads, `arra/join`,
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

A plain request with only the login is refused in both. A space's own token still starts a run over that space's own projects, and a server
without any credential keeps working for the person at the machine.

The switch is about a login. Who else a route lets in stays that route's own rule. Addresses saved while the switch was off stay saved and are used: look at the
embedding services and the menu source when you set it. Two routes send something and are not in the list:

- `GET /api/arra/read` asks a joined hub for a note of that hub which is not here: a read, to an address the owner joined;
- `POST /api/vector/embedders/:name/test` sends a fixed text to a service that is saved already.

### The plugin indexes

`POST plugins/indexes`, `plugins/indexes/action`, `PUT plugins/indexes/default` and `DELETE plugins/indexes/:name` take the master token, whatever the
switch says (`TOKEN_ONLY`). An index's `tokenEnv` names a variable made for it, `ARRA_PLUGIN_INDEX_TOKEN_<NAME>`: that is checked when the index is saved and
when it is asked. An index in the file with another name is asked without a token, and the list says so.

## A lost password

The master token reads and changes the settings of a locked space, and is not asked for the current password: `GET` and `POST /api/settings/`
(`{"authEnabled": false}` or `{"removePassword": true}`), `/api/settings/tools`. From any machine, for the default space and for a named one. It opens the lock, not the space:
a space with a token of its own (`ORACLE_TENANT_TOKENS`), a private one above all, asks for that token as well, and nothing here stands in for it. A login is asked for the sign-in like anybody.

One passkey signs in to every space. So a login adds and removes none, whatever is locked: adding takes the setup code of the machine or the master token,
removing takes the master token ([admin-trust.md](./admin-trust.md), "Why passkeys"). Passkeys made before a sign-in was switched on open it too: look at the
list (Settings > Passkeys, `GET /api/auth/passkeys`) before you switch it on.

## A write from a page of another site

`src/middleware/cross-site-writes.ts` answers 403 to every `POST`, `PUT`, `PATCH` and `DELETE` that a browser marks as sent by another site
(`Sec-Fetch-Site`, or without it an `Origin` that is not this `Host`), on core's routes and on every plugin's. Let on are:

- a request with neither header: the command line, curl, MCP clients, paired oracles and the hub's nodes;
- an origin on the CORS list, so a hosted Studio saves notes, traces and threads where the server's owner allows that origin. This gives the
  page no right of its own: the route still asks for whatever it asks of everybody, and a login does not count there;
- the server's own token as Bearer;
- `/mcp`: it takes a Bearer for every call, and desktop MCP clients send an `Origin` of their own. The list is `OPEN_TO_OTHER_SITES`, each entry with its reason.
