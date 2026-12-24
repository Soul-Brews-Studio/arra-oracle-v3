# Arra Oracle V3 HTTP API Reference

OpenAPI-style route inventory for Elysia modules under `src/routes/`.
Most `/api/*` endpoints are also reachable as `/api/v1/*`; unversioned infrastructure paths such as `/api/health` remain direct.
Common error body: `{ "error": string }` or route-specific `{ success: false, error: string }`.
Protected routes may require API token/session auth; tenant-aware routes honor `X-Oracle-Tenant`.
Writes of the menu, the tiers and the content types are for the owner, and a write from a page of another site is `403`: [server-wide-writes.md](./server-wide-writes.md). A write (`POST`, `PUT`, `PATCH`, `DELETE`) under an `X-Oracle-Tenant` this server does not know is `403` unless an admin sends it; a read of such a space is `200` and empty, also when the read is a `POST` (`/api/verify` report (the owner's), `/api/tiers/resolve` dry run). Without a valid credential on a protected server the answer is the usual `401`, whatever the space (`docs/admin-trust.md`).

## Auth and settings

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/auth/status` | Cookie/session context. | `{ authenticated, authEnabled, localBypass }` |
| POST | `/api/auth/login` | `{ password }` | Sets `oracle_session`; `{ success: true }` |
| POST | `/api/auth/logout` | Session cookie. | Clears session; `{ success: true }` |
| GET | `/api/settings` | Session auth. | Settings object. |
| POST | `/api/settings` | Partial settings JSON. | Updated settings; with `authEnabled: true` also `passkeys`, the ones that open it too. |
| GET | `/api/settings/system` | Session auth. | Storage, embedder, migration status. |

## Health, metrics, dashboard

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/health` | None. | Aggregate `{ status, healthStatus, subsystems, uptime, version }` |
| GET | `/api/stats` | Optional `X-Oracle-Tenant`. | Document, vector, vault, tenant-scoped counts. |
| GET | `/api/oracles` | Optional tenant header. | Oracle identities/projects summary. |
| GET | `/api/oracles/profiles` | None. | Code-backed Oracle profile registry. |
| GET | `/api/oracles/profiles/:slug` | Profile slug/id. | Oracle profile detail or 404. |
| GET | `/api/oracles/thor` | None. | Thor Oracle Stormforge profile alias. |
| GET | `/api/metrics` | None. | Runtime metrics snapshot. |
| GET | `/api/dashboard` | Query filters optional. | Dashboard summary cards. |
| GET | `/api/dashboard/summary` | Query filters optional. | Same summary alias. |
| GET | `/api/dashboard/activity` | `days?` | Search/learning activity. |
| GET | `/api/dashboard/growth` | `period?, days?` | Growth series. |
| GET | `/api/session/stats` | None. | Session/runtime stats. |

## Search, knowledge, learn, memory

`POST /api/ask` (for the owner of the server: the master token, see [admin-trust.md](./admin-trust.md); cited answers: `{ question | q, llm?, limit?, type?, project?, cwd?, model?, asOf? }`) is the installed plugin `ask`'s, [arra-ask](https://github.com/Soul-Brews-Studio/arra-ask), not a core route: without the plugin it answers the moved-to-plugin hint.

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/search` | `q` required; `limit?, mode?, cwd?`, and the filters below | `{ query, results, total, searchTimeMs }` |
| GET | `/api/reflect` | None. | Reflection content or fallback error object. |
| GET | `/api/list` | Optional filters. `type=feed` lists the types that belong in the Feed's All tab (content type setting `feed.all`); `exclude_type=a,b` drops types. | Document list. |
| GET | `/api/learn` | None. | `{ items, total }` active learn entries. |
| POST | `/api/learn` | `{ pattern, concepts?, source?, project?, id?, origin?, sourceFile? }` | Created learning `{ success, id, file }` or row. `project` (here, on `PUT /api/learn/:id` and as `project`/`repo` of `POST /api/research/note`) takes every form `oracle_learn` takes: `owner/repo`, `github.com/owner/repo`, a GitHub URL, a local path, or any other plain name of `/`-separated segments such as `my-project`. It is stored as sent, lowercased, without the spaces around it (`Owner/Repo` is stored as `owner/repo`; the embedded `oracle_learn` tool stores `github.com/owner/repo`); a blank value is stored as no project. No `.` or `..` segment, no empty segment (one `/` at the start or the end is fine), no backslash, no control character anywhere (line breaks U+0085, U+2028, U+2029 included; a value of control characters only is refused too), at most 200 characters; anything else is 400 `Invalid project`. On `PUT`, the row's own stored `project` sent back is no change and is always accepted. A chosen `id` is letters, digits and `._:-`, never a dot first (400 `Invalid learning id`). `sourceFile` (here and on `PUT /api/learn/:id`) names a note relative to the repo root: a `.md` file under `ψ/memory/`, with no folder or name that starts with a dot; anything else is 400 `Invalid learning sourceFile`. With no `sourceFile` the note goes to the server's own `ψ/memory/learnings`, whatever that folder is (a link included). |
| GET | `/api/learn/:id` | `id` path. | Learning row or 404. |
| PUT | `/api/learn/:id` | Partial learn update. | Updated learning row. |
| DELETE | `/api/learn/:id` | `id` path. | Soft-delete marker. |
| POST | `/api/handoff` | Handoff JSON payload. | Persisted handoff result. |
| GET | `/api/inbox` | None. | Inbox/knowledge messages. |

`/api/memory/*` is the installed plugin `memory-tiers`' ([arra-memory-tiers](https://github.com/Soul-Brews-Studio/arra-memory-tiers)), not a core route; without it these paths answer a 404 that names the plugin. `POST /api/memory/save` (`{ content, title?, tags?, source? }` answers `{ success, memory, vector }`) and `/api/memory/closeout` (`{ summary, title?, next?, blockers?, artifacts?, tags? }`), `GET /api/memory/recall` (`q?, limit?`), `/search` (`q` required), `/morning-tape` (`limit?, format=json|markdown|md`), `/fanout` (`q, limit?`), `/stats`, `/tiers`, `/worker`, and the review `GET /api/memory/consolidation/pending|suggestions` with `POST .../:id/approve|reject`: the same URLs and bytes core answered. `recall`, `search`, `morning-tape`, `fanout` and `tiers` take the master token, `stats` the token or an admin login ([admin-trust.md](./admin-trust.md)).

### Search filters

`GET /api/search`, MCP `oracle_search`, `POST /api/v1/search/chain` / `oracle_search_chain` and `arra-cli search` share one parser (`src/search/filters.ts`). A list is a comma-separated value or a repeated parameter (an array on MCP). Filters combine by AND across kinds, OR inside a kind, and apply to keyword, vector and hybrid results alike.

| Param | Meaning |
|---|---|
| `org` | `laris-co` or `github.com/laris-co`: every project under that org, case-insensitive. A note with no project is not under any org. |
| `project` | One or several exact lowercase `github.com/org/repo`; returns those projects plus universal (no project) notes. `cwd` names the project only when neither `project` nor `org` is given. |
| `type` | `all` (default), or one or several content type keys: built-in, owner-defined (`oracle_type_list`), or older document types (`pattern`, `distillation`, `security-corpus`). An unknown type answers `400` with the known ones (MCP: an error). |
| `tag` | Concept(s): a note matches when it carries ANY of them; `match=all` asks for every one. Case-insensitive. |

Example: `GET /api/search?q=deploy&org=laris-co&type=finding,learning&tag=ops,infra`. The response echoes the active filters as `filters`.

## Vector and indexer

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/vector/search` | `q, limit?, offset?, type?, project?, cwd?, model?` | Vector search results. |
| GET | `/api/vector/fanout` | `q, fanout?, limit?, type?, cache?` | Merged multi-backend results/errors. |
| GET | `/api/vector/fanout/cache` | None. | Query cache stats. |
| DELETE | `/api/vector/fanout/cache` | None. | `{ success, cache }` |
| GET | `/api/similar` | `id?, limit?, model?` | Nearest-neighbor docs. |
| GET | `/api/compare` | `q?, models?, limit?, type?, project?, cwd?` | Cross-model comparison. |
| GET | `/api/map` | Query filters optional. | 2D vector map. |
| GET | `/api/map3d` | `model?` | 3D projection. |
| GET | `/api/vector/stats` | None. | Per-engine collection counts. |
| GET | `/api/vector/health` | None. | `{ status, engines, providers?, freshness? }` |
| GET | `/api/vector/status` | None. | Health alias. |
| GET | `/api/vector/documents` | `collection?, limit?, offset?` | Paged vector docs. |
| GET | `/api/vector/export/formats` | None. | Registered export formats. |
| GET | `/api/vector/export` | `collection, format?, limit?, offset?` | Stream/export docs. |
| GET | `/api/vector/export/progress` | Export query. | Progress event stream. |
| GET | `/api/vector/config` | None. | Vector config + health/counts. |
| PATCH | `/api/vector/config` | `{ embedder? }` | Updated config. |
| POST | `/api/vector/config/reload` | None. | Cache reload result. |
| POST/PUT | `/api/vector/config/:collection` | Collection config body. | Upsert/update collection. |
| DELETE | `/api/vector/config/:collection` | `collection` path. | Deleted config result. |
| POST | `/api/vector/config/:collection/test` | `collection` path. | Probe result. |
| POST | `/api/vector/config/:collection/primary` | `collection` path. | Primary selection. |
| GET | `/api/vector/providers` | None. | Detected embedding providers. |
| POST | `/api/vector/providers/test` | `{ provider, model?, text? }` | Probe vector dimensions/status. |
| GET | `/api/vector/index/models` | None. | Available vector models/counts. |
| GET | `/api/vector/models` | None. | Model registry alias. |
| POST | `/api/vector/index/start` | `{ model?, batchSize? }` | `{ jobId, status, model, batchSize }` |
| GET | `/api/vector/index/status` | None. | Current index job status. An admin sees the whole job; a space sees the state and counts of its own job only (else an idle job). |
| GET | `/api/indexer/vaults` | None. | Vault scanner: each vault's notes per area, clones, links out, and what the index holds. Read only. `roots`, `root` and `psiDir` are filled for the owner only. |
| GET | `/api/indexer/config` | None. | Indexer config/status. |
| POST | `/api/indexer/scan` | Scan request body; for admins. | The markdown files under the server's root, or under `sourcePath`. |
| POST | `/api/indexer/start` | Start request body. | Start result. |
| GET | `/api/indexer/progress` | None. | Indexing progress. |
| POST | `/api/indexer/stop` | None. | Stop result. |

## Menu, plugins, MCP, files

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/menu` | `group?, source?, page?, limit?` | Menu items. |
| GET | `/api/menu/search` | `q` | Matching menu items. |
| GET | `/api/menu/tree` | Admin query optional. | Menu tree. |
| GET | `/api/menu/items` | Admin query optional. | Raw menu rows. |
| POST | `/api/menu/items` | Menu item body. | Created item. |
| PATCH | `/api/menu/items/:id` | Partial item body. | Updated item. |
| DELETE | `/api/menu/items/:id` | `id` path. | Delete result. |
| POST | `/api/menu` | Custom/menu item body. | Created menu item. |
| PUT | `/api/menu/:id` | Menu update body. | Updated item. |
| DELETE | `/api/menu/:id` | `id` path. | Delete result. |
| GET | `/api/menu/custom` | None. | Custom menu config. |
| POST | `/api/menu/custom` | Custom item body. | Save result. |
| DELETE | `/api/menu/custom/*` | Wildcard path. | Delete custom entry. |
| POST | `/api/menu/reorder` | Ordered ids. | Reorder result. |
| POST | `/api/menu/reset/:id` | `id` path. | Reset item. |
| GET | `/api/menu/source` | None. | Menu source status. |
| POST | `/api/menu/source` | Source config body. | Save source. |
| DELETE | `/api/menu/source` | Source selector. | Remove source. |
| GET | `/api/menu/source/official` | None. | Official menu source. |
| POST | `/api/menu/reset-all` | None. | Reset all menu rows. |
| POST | `/api/menu/reload` | None. | Reload/seed menu. |
| GET | `/api/plugins` | `kind=canvas?` | Plugin registry entries or CanvasPlugin metadata. |
| GET | `/api/plugins/:name` | `name` path. | Plugin details or file plugin details. |
| PATCH | `/api/plugins/:name/state` | `{ enabled }` | Enable/disable state. |
| GET | `/api/mcp/tools` | None. | Core + plugin MCP tools. |
| GET | `/api/graph` | None. | Knowledge graph data. |
| GET | `/api/context` | `cwd`: a folder, for the owner of the server only. | Project and git state of that folder, else of the server's own. |
| GET | `/api/capture` | - | `{ captured: false, captures: [], total: 0 }` |
| POST | `/api/capture` | any body | A compatibility answer: `{ captured: false, accepted: true, fields }`, `fields` being the names sent. Nothing is stored or sent. |
| GET | `/api/file` | `path` | File metadata/content. |
| GET | `/api/read` | `path` | File text. |
| GET | `/api/doc/:id` | `id` path. Under `X-Oracle-Tenant: *` it finds the note in any space. | Document detail. |
| PATCH | `/api/doc/:id` | Partial doc body. | Updated doc. For the owner, or a named space with its own token on its own note ([admin-trust.md](./admin-trust.md)). |
| POST | `/api/doc` | Document body. `source_file`: a note under `ψ/memory/`, a new `.md` path under `imported/`, or left out (`imported/<id>.md`); any other relative path takes the owner. Never a file of another space. | Created doc. |
| GET | `/api/logs` | `lines?` | Log tail. |

`/api/canvas/plugins`, `/api/canvas/plugins/:id`, `/api/canvas/registry`, `/api/plugins/canvas` and `/api/plugins/canvas/:id` are not core routes: the installed plugin `canvas` ([arra-canvas](https://github.com/Soul-Brews-Studio/arra-canvas)) answers them, and `GET /api/plugins?kind=canvas` stays core's.

## Collaboration, social, traces, schedule

`/api/threads`, `/api/thread`, `/api/thread/:id` and `/api/thread/:id/status` are not core routes: the installed plugin `forum` ([arra-forum](https://github.com/Soul-Brews-Studio/arra-forum)) answers them, with the same status codes and bytes core did. Without it they answer a 404 that names the plugin.

`GET /api/lens/status`, `GET /api/lens/sessions`, `GET /api/lens/sessions/:id`, `GET /api/lens/search` (the recorded Claude and Codex sessions) and `POST /api/session/:id/summary` (body `{ summary, oracle? }`: 201, 400, 409) are not core routes: the installed plugin `sessions` ([arra-sessions](https://github.com/Soul-Brews-Studio/arra-sessions)) answers them. The `/api/lens` routes are for the owner of the server only: the master token, not an admin login (401 or 403 for everyone else, see [admin-trust.md](admin-trust.md)); the summary route keeps the status codes and bytes core had. Without the plugin they answer a 404 that names it. `GET /api/sessions` and `GET /api/session/stats` stay core's.

The activity feed (`GET` and `POST /api/feed/`: list and append events) is the plugin `feed` (`Soul-Brews-Studio/arra-feed`), not core; a server without it answers 404 `moved to plugin`.

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/traces` | Filters optional. | Trace list. |
| GET | `/api/traces/:id` | `id` path. | Trace detail. |
| GET | `/api/traces/:id/chain` | `id` path. | Trace chain. |
| GET | `/api/traces/:id/linked-chain` | `id` path. | Linked trace chain. |
| GET | `/api/traces/:id/doc-ids` | `id` path. | `{ ids: { <found path>: <document id> } }`: the document each found path was indexed as. |
| POST | `/api/traces/:id/link` | Link body. | Link result. |
| DELETE | `/api/traces/:id/link` | Link selector. | Unlink result. |
| POST | `/api/traces/:id/distill` | Distill body; optional `finding`/`metadata`. | Distillation result. |
| POST | `/api/vault/sync` | Sync request body. | Vault sync result. For admins; a named space's sync needs that space's own token (401/403 before anything is read or copied). `reindex` from a named space indexes that space's own projects only (`reindexScope: "own-projects"`). |
| GET | `/api/supersede` | Filters optional. | Supersede records. |
| POST | `/api/supersede` | Supersede create body. | Created supersede link. |
| GET | `/api/supersede/chain/:path` | Encoded path. | Supersede chain. |
| GET | `/api/tenants` | None. | `{ tenants, count }` |
| POST | `/api/tenants` | `{ id, name?, status? }`. Admin only (401/403). | Upserted tenant. The way a space is created. |
| GET | `/api/tenants/:id` | `id` path. | Tenant detail. |

Schedule is a plugin, not a core route (#3151): `GET` and `POST /api/schedule`, `PATCH /api/schedule/:id` and `GET /api/schedule/md`
are served by `Soul-Brews-Studio/arra-schedule` (`maw plugin install Soul-Brews-Studio/arra-schedule`). With the plugin installed they
need the Bearer token when `ARRA_API_TOKEN` or `ARRA_API_KEY` is set, the same as core routes; `PATCH` writes only `date`, `event`, `time`,
`notes`, `recurring` and `status`. Without it the four paths answer 404 with the moved-to-plugin hint. The `oracle_schedule_add` and
`oracle_schedule_list` MCP tools come with the plugin.

## Federation mesh and daemon-local routes

The four `/api/federation` mesh routes are served by the plugin `arra-federation` (install it with
`maw plugin install Soul-Brews-Studio/arra-federation`); core answers 404 for them without it. The hub door under the
same prefix is core's. Every plugin route needs `Authorization: Bearer <value>` when `ARRA_API_TOKEN` or `ARRA_API_KEY`
is set. A plugin route for the owner of the server takes the master token in any case: [admin-trust.md](./admin-trust.md).

| Method | Path | Request | Response |
|---|---|---|---|
| GET | `/api/federation/status` | Bearer token when `ARRA_API_TOKEN` or `ARRA_API_KEY` is set. | Provider status and active capabilities. |
| GET | `/api/federation/capabilities` | Bearer token when `ARRA_API_TOKEN` or `ARRA_API_KEY` is set. | Capability list and mesh node count. |
| GET | `/api/federation/mesh/nodes` | Bearer token when `ARRA_API_TOKEN` or `ARRA_API_KEY` is set. | Registered mesh nodes. |
| POST | `/api/federation/mesh/nodes/register` | Mesh node body; bearer token when `ARRA_API_TOKEN` or `ARRA_API_KEY` is set. | Registered mesh node or 400 error. |
| GET | `/api/indexer-daemon/health` | Plugin `indexer-daemon` (was the daemon's own port, `/health`). | Indexer daemon health/queue depth. |
| POST | `/api/indexer-daemon/index` | `{ doc_id, model_key? }`; the master token. | Enqueued daemon jobs. |
| GET | `/api/indexer-daemon/jobs` | `status?, model?, limit?`; the master token or an admin login. | Recent daemon jobs of the space the request names; with none named the default space, and for the master token every space. The id of a private space's note is not shown. |
| GET | `/api/indexer-daemon/events` | SSE client; the master token. | Worker event stream. |
| POST | `/api/indexer-daemon/drain` | The master token. | Request daemon drain (stop taking work). |
