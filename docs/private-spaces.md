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
  when the request names none. A `tenant_id`, `tenantId` or `tenant` the plugin puts in the metadata itself is
  dropped, never kept. Metadata keeps plain strings, numbers and booleans only; an id must be a non-empty,
  well-formed string (no lone surrogate), or the whole call is refused.
- `addDocuments` and `deleteDocuments` are refused when one of the ids is another space's: its document row, or the
  stored stamp of the vector. A stored stamp that names another space refuses the call even when the caller has a
  document row under that id (where the store reads stamps back by id).
- The check and the write are one step: two spaces that write the same new id at the same moment get one winner and
  one refusal. sqlite-vec does this inside its own write transaction, so it holds across processes and takes no lock
  in the server. Every other store (LanceDB, the proxy store, a plugin's engine) shares ONE lock in the server
  process, whatever the collection or endpoint: two model keys can be the same store behind. LanceDB documents are
  embedded before the lock is taken; the proxy store embeds on its own side, inside the lock. A write that waits
  more than 120 s for the lock fails with `the vector store is busy with another write` and writes nothing. A second
  server process on the same LanceDB or proxy store is not held back.
- A store that cannot read one id back (the proxy store) is read whole first, for every caller, when it can prove
  it gave every row: its stats give a real row count, the store holds fewer than 1000 rows, and the export answers
  exactly that many rows, each id once. Then the stored stamps decide, as above.
- When there is no such proof, a write or delete of a vector without a document row is refused for every space with
  `this vector store cannot say whose ...`. One case still passes: the default space on a server with no other space
  at all (no per-space token or API key, no private space, no `tenants` row but `default`, and no row under another
  `tenant_id` in any table: documents, traces, member tokens). A database read that fails counts as "has another
  space". A space is remembered by a `tenants` row the first time it writes a vector without a document row, so a
  store that later grows past 1000 rows refuses the default space instead of trusting it. Vectors of indexed
  documents are not affected: their document row says whose they are.
- A document a plugin tags for a private space is still not written; the server now logs one warning with the
  plugin's name and the count.
- `vectors manifest-orphans` counts a removed model whose own key holds an `@` (`embed@v2`) apart from a space's old
  `<model>@<space>` rows. It is listed under its full key and moved to the backup table only by `--model <full key>
  --apply`. A space is known by a `tenants` row, a `tenant_id` in any table, or an id in the token, API-key or
  private-space settings. The name alone cannot say which reading is right, so each `<model>@<space>` key counted
  is printed with how it was read, and an "own key" line says it may be a space with no row left. A
  `<model>@<x>@<space>` key is reported under removed model `<model>@<x>`. Nothing is deleted.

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
