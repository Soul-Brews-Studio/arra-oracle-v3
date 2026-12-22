# Private spaces

A private space is a space that stays out of sight and out of reach unless a request carries its own token. It was
made for the `relic` space (session titles and memory notes, #3374) but works for any space id.

## The rule

Two environment variables, both set in the SERVER environment only:

- `ORACLE_PRIVATE_SPACES`: a comma list of space ids, for example `relic`. `default` and `*` can never be private;
  they are ignored with one console warning.
- `ORACLE_TENANT_TOKENS`: the usual per-space tokens. A private space needs its OWN entry (`relic=<long random token>`).
  The `*` entry does not count for a private space.

## What each part of the system sees

- Studio: the space is absent from the picker, from Vaults and from the home stats (`GET /api/tenants` and `/api/v1/tenants`
  do not list it; `GET /api/tenants/relic` is a 404). "Everything" (`X-Oracle-Tenant: *`) never includes it.
- All-spaces reads (`/api/search`, `/api/list`, `/api/doc/<id>`, `/api/traces`, `/api/traces/<id>`): the space is
  excluded, even with the master token. Setting a relic token does not turn Everything into a 403 for people without
  the master token: a private space is not counted by the all-spaces token gate.
- A request naming the space (`X-Oracle-Tenant: relic`) is refused with 400 unless it carries the space's own token.
- Connect: no invite and no token for it, self-service or invite, even for an admin (403). An invite that names it is
  not spent.
- MCP: a member token pinned to it is refused. Over stdio the process needs both `ORACLE_TENANT_TOKEN` set explicitly
  and a matching `relic=<token>` entry in its own `ORACLE_TENANT_TOKENS` (with `ORACLE_PRIVATE_SPACES` set), or the
  local check refuses it. Proxied tools are enforced again by the upstream server, which is the real gate.
- `POST /api/indexer/vaults/ingest` never writes vault notes into it (403), and a body-named space needs its token.
- Indexer, reindex, the Huginn sweep and the JSON/CSV export with no header cover the default space only, so they never
  read or erase a private space.
- A named space that is not an admin indexes its own projects only (the projects under its owner name): `POST
  /api/indexer/reindex` with no path, the picks of `POST /api/indexer/vaults/ingest`, and the reindex of `POST
  /api/vault/sync`. Every project under the root is the default space's run, or an admin's.
  A project is the space's own by its name and by where it really is: a `ψ`, or a directory inside it, that is a
  symlink into another project's vault (or out of the root) is left out of such a run. Hard links are not seen.

## Plugin vectors (`host.vector`)

The vector store is one store for every space, so a plugin's write by id is checked against who owns that id.

- Every vector a plugin writes is stamped with the calling space: `tenant_id` is the space of the request, `default`
  when the request names none. A `tenant_id` the plugin puts in the metadata itself is replaced, never kept.
- `addDocuments` and `deleteDocuments` are refused when one of the ids is another space's (its document row, or the
  stored stamp of a vector that has no document row). The check and the write are one step: two spaces that write
  the same new id at the same moment get one winner and one refusal. This holds inside one server process; sqlite-vec
  also holds it across processes (its write transaction), LanceDB and the proxy store do not.
- A store that cannot read one id back (the proxy store) cannot say whose a vector without a document row is. Such a
  write or delete is refused for every space, the default one too, with `this vector store cannot say whose ...`.
  Two cases still pass: a server with no named space at all (no per-space token or API key, no private space, no
  space but `default` in the database), and a store small enough to be read whole (up to 1000 rows through the
  proxy export). Vectors of indexed documents are not affected: their document row says whose they are.
- `vectors manifest-orphans` counts a removed model whose own key holds an `@` (`embed@v2`) apart from a space's old
  `<model>@<space>` rows. It is listed under its full key and moved to the backup table only by `--model <full key>
  --apply`. Nothing is deleted.

## Why it fails closed

A space that is private but has no token would otherwise be open to anyone who knows its id. With no entry of its own
the request is refused (400, `private space "relic" has no token configured`), and the `*` token cannot open it,
because `*` is handed to many clients. An explicit list was chosen over "every space that has a token" because the
implicit rule would hide existing company spaces.

## What it does NOT protect

- The database file itself, and anyone who can read it.
- `data export` and the whole-database backup copy (`oracle.db.backup-*`): both contain every space.
- In-process plugins that use `host.db`.
- Anyone who holds the server environment (the token is in it).

## Ops steps

1. Put `relic=<long random token>` in `ORACLE_TENANT_TOKENS` in the server env only: no `*` token, never in an MCP client config.
2. Set `ORACLE_PRIVATE_SPACES=relic` and restart.
3. Never `POST /api/tenants` for relic by hand.
4. Check: `GET /api/tenants` has no relic; `X-Oracle-Tenant: relic` without a token gives 400, with it 200;
   `X-Oracle-Tenant: *` gives 200 and no relic rows, with the master token too; `POST /api/connect/invites` with the relic
   header and token gives 403; `POST /api/indexer/vaults/ingest {"space":"relic"}` gives 403.
