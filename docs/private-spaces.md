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
- A file it owns (a row of its own, `ψ/tenants/<id>/`, a project of its name, or another name of the same real file) is read
  and moved through no other space's row, whoever wrote that row and when (`src/tools/file-owner.ts`).
- Indexer, reindex, the Huginn sweep and the JSON/CSV export with no header cover the default space only, so they never
  read or erase a private space.
- A named space that is not an admin indexes its own projects only (the projects under its owner name): `POST
  /api/indexer/reindex` with no path, the picks of `POST /api/indexer/vaults/ingest`, and the reindex of `POST
  /api/vault/sync`, with that space's own token. Every project under the root is an admin's run, and so is a sync of the vault or a
  scan of the server's files.
  A project is the space's own by its name and by where it really is: a `ψ`, or a directory inside it, that is a
  symlink into another project's vault (or out of the root) is left out of such a run. Hard links are not seen.
- Every index run, an admin's and `bun run index` too, reads only what really lies in its vault, and a private space's
  vault only for that space's own run (`src/indexer/vault-scope.ts`). A project's `ψ` is read
  where it really keeps its `<host>/<owner>/<repo>/ψ` name: its own directory, a vault repo (`vault migrate --symlink`) or
  a checkout outside the root; the root's own `ψ` may be a link. Names are compared without case and Unicode form. The run
  logs how many paths it left out. `ORACLE_INDEX_FOLLOW_LINKS_OUT=1` follows links out of a vault again, never into a
  private space's vault. A row from an earlier run goes when its file is gone from disk.
  Rows indexed earlier under a linked second name of a vault stay until they are removed by hand.
  Not recognised as private when it lies under the run's own root: text of the project outside its `ψ` (its `docs/`, say),
  and the `ψ` of a worktree inside it. A link that leads out of the root into a private project's repo is
  followed only in that space's own run.
  Any repo named like a private space counts as that space's: with `relic` private, `github.com/acme/relic` is in no other
  space's run, `acme`'s own included.
  This check does not cover whose space the notes go to: an admin's run in a named space without a path, and the CLI with
  `ORACLE_TENANT_ID`, still index the whole root into that space (minus private vaults), on purpose (#3422).

## How a space comes to exist

A private space exists because it is listed here and has its token entry: its token holder writes into it with no admin,
and its `tenants` row is made by the first note. Any other space is made by an admin (`POST /api/tenants`, or an admin's
first write). A write under an id this server does not know, from a caller who is not an admin, is a 403 and stores
nothing (#3388, `docs/admin-trust.md`).

## Plugin vectors (`host.vector`)

The vector store is one store for every space, so a plugin's write by id is checked against who owns that id.

- Every vector a plugin writes is stamped with the calling space: `tenant_id` is the space of the request, `default`
  when the request names none. A `tenant_id`, `tenantId` or `tenant` the plugin puts in the metadata itself is
  dropped, never kept. The input is copied into plain values first: a document becomes exactly `id`, `document`,
  `metadata`, `vector`, and no other field or method of the plugin's objects is kept or called. Metadata keeps plain
  strings, numbers and booleans only; an id must be a non-empty, well-formed string (no lone surrogate), a document
  text a string, a vector an array of finite numbers, or the whole call is refused. An id takes at most 2048 characters
  and 16 chunk or entity parts.
- `addDocuments` and `deleteDocuments` are refused when one of the ids is another space's: its document row, or the
  stored stamp of the vector. A stored stamp that names another space always refuses the call: also when the caller
  has a document row under that id, and also on a single-user server (a store an older build filled). The space
  that stamp names is then remembered as a space of this server.
- Stored metadata that cannot be read as an object (null, a string, an array), or whose stamp is not a non-blank
  string, means "cannot say", not "unstamped": a vector without a document row under it is refused like "no proof"
  below.
- The check and the write are one step: two spaces that write the same new id at the same moment get one winner and
  one refusal. sqlite-vec does this inside its own write transaction, so it holds across processes and takes no lock
  in the server. Every other store (LanceDB, the proxy store, a plugin's engine) shares ONE lock in the server
  process, whatever the collection or endpoint: two model keys can be the same store behind. LanceDB documents are
  embedded before the lock is taken; the proxy store embeds on its own side, inside the lock. A write that waits
  more than 120 s for the lock fails with `the vector store is busy with another write` and writes nothing. The
  holder itself is never timed out: a store call that never returns blocks every plugin vector write to a
  non-sqlite store until the server is restarted (the proxy store's request timeout ends its own calls). A second
  server process on the same LanceDB or proxy store is not held back.
- The stored stamps are read on every call. sqlite-vec and LanceDB read them by id. A store that cannot (the proxy
  store) is read whole instead, once per call however many ids it brings, when it can prove it gave every row: its
  stats give a real row count, the store holds fewer than 1000 rows, and the export answers exactly that many rows,
  each id once. The 1000 counts every row of the store, the vectors of indexed documents included, not only a
  plugin's. The read asks the service for `GET /vectors/export?limit=N&fields=metadata`: the server's own proxy
  service then sends no embeddings and no text; a service that ignores `fields` answers the full export, which
  works the same and costs more (measured, 100 writes on 890 rows of 1024 numbers: 2.3 s and 1.9 GB read with the
  full export, 20 ms and 1 MB with metadata only).
- "No proof" is every case where that whole read is not to be had: 1000 rows or more, no usable count, no export
  route (404), an export that is not supported (501), fails (500) or is slower than the request timeout, an answer
  with a row missing or an id twice. No proof never fails the call by itself. It means: a write or delete of a
  vector without a document row is refused for every space with `this vector store cannot say whose ...`, and
  vectors of the caller's own indexed documents are written unread.
- The single-user exception: with no proof, the default space still writes and deletes vectors without a document
  row on a server with no other space at all (no per-space token or API key, no private space, no `tenants` row
  but `default`, and no row under another `tenant_id` in any table: documents, traces, member tokens). A database
  read that fails counts as "has another space". A space is remembered by a `tenants` row before its first allowed
  add of a vector without a document row (a delete or a refused add remembers nothing; when the row cannot be
  written the add fails and stores nothing), so a store that later grows past 1000 rows refuses the default space
  instead of trusting it. One gap stays: a proxy store with no proof that already holds another space's vectors,
  on a server with no trace of that space, is single-user to the server.
- Plugin code runs inside the server with the server's full rights. These checks stop mistakes and input that came
  in with a request (an id, a metadata value, a document a caller sent); they do not hold back a plugin that is
  itself hostile. Install only plugins you trust.
- A document a plugin tags for a private space is still not written; the server now logs one warning with the
  plugin's name and the count.
- `vectors manifest-orphans` counts a removed model whose own key holds an `@` (`embed@v2`) apart from a space's old
  `<model>@<space>` rows. It is listed under its full key and moved to the backup table only by `--model <full key>
  --apply`. A space is known by a `tenants` row, a `tenant_id` in any table, or an id in the token, API-key or
  private-space settings. The name alone cannot say which reading is right, so each `<model>@<space>` key counted
  is printed with how it was read, and an "own key" line says it may be a space with no row left. A
  `<model>@<x>@<space>` key is reported under removed model `<model>@<x>`. Nothing is deleted.

## Where a private space's text may go

The host refuses these for a private space:

- The shared embedder.
- The shared vector store.
- The reranker.
- A plugin's LLM call (`host.llm`, sent to `ORACLE_ASK_LLM_URL`). `host.llm.available()` is false. This covers calls made while
  serving the private space. A plugin's background job (started at load or by a timer) runs without a space, so it must
  skip private spaces itself.
- The server route (`/api/plugins/<name>/server/*`) of an embedder or vector plugin.

The gateway does not proxy a request whose headers name a private space. While any space is private, the gateway does
not proxy `/mcp` for anyone, because an MCP call can name its space in the tool arguments.

The host does not inspect these:

- A plugin PROXY manifest (`proxy[]`) sends the whole request to its target, as sent.
- A plugin SIDECAR (its `server` block, when it is not an embedder or vector plugin) receives the whole request, as
  sent.
- A plugin's own code is outside any host check.

So an admin who installs a plugin on a server with private spaces is deciding where that text may go.

The index scripts run without a request and are outside this rule.

### A worker and the space of a note

A worker that takes jobs with `host.indexing.claim` runs with no space, and does each job in the space of its note: the text it
reads and the vector it writes. A request with no space header that claims jobs is treated the same: it gets the texts of the notes
it claimed. A private space's job is not handed out. It ends with the reason, and its note's id is not listed.
While any space is private, the job of a note that has no row any more ends too ("gone"), because its id may be a private one.

The notes and the vectors are in two different stores, so no transaction covers both. A claimed note is therefore looked up right
before its vector is written, and again right after:

- sqlite-vec: the look before, the write and the commit run in one go, and nothing in this server process comes between. Another
  process that uses the same database can.
- LanceDB, the proxy store and other engines: the lock in the server keeps other plugin writes out, not a change of the note. When the
  note was deleted, moved or made private during the write, the look after it finds that, the vector is deleted again and the job
  fails. For that moment the vector was in the store. If the delete fails, or the notes cannot be read then, the server log and the job say so.
- A crash of the server between the write and the look after it leaves the vector. So does a note that is deleted or made private later:
  `vectors purge-private --apply` removes the vectors of a private space's notes.

## Private vectors (not in use yet)

A private space is searched by keyword only. These settings prepare a vector store of its own for it. **Nothing uses that
store yet**: with the settings below search and learn behave exactly as without them, and no folder is made.

Server environment only, never the vector config file, because that file can be changed over HTTP:

- `ORACLE_PRIVATE_VECTOR_SPACES`: a comma list of the space ids to switch on, for example `relic`. Unset means off.
- `ORACLE_PRIVATE_EMBED_URL`: the embedder on this machine, for example `http://127.0.0.1:11434`. It must be plain `http` on
  `127.0.0.1` or `[::1]` with a port other than 80, and nothing after the port. `localhost` is refused, because it is a name lookup.
- `ORACLE_PRIVATE_EMBED_MODEL`: its model, for example `embeddinggemma`. It must answer with 768 dimensions. An Ollama cloud
  model (a name that ends in `-cloud` or `:cloud`) is refused, because it runs on another machine. That check goes by name
  only: do not give a cloud model another name, and make sure the program on that port embeds on this machine.

A space is on only when it is in that list, is in `ORACLE_PRIVATE_SPACES`, has its own token entry, has an id of lowercase
letters, digits, `_` and `-` (64 at most, starting with a letter or digit), and the embedder settings are right. A wrong
setting never stops the server: the space stays keyword-only and the server logs one line at startup with the entry's place
in the list and the reason, without the id.

**The proxy rule.** With `HTTP_PROXY`, `HTTPS_PROXY` or `ALL_PROXY` set (any case), the feature is off, also when `NO_PROXY`
names the address: Bun sends even a call to 127.0.0.1 through the proxy, so the text would leave the machine. With `BUN_CONFIG_VERBOSE_FETCH`
set it is off too: Bun would print the text to the server's log.

A paired oracle cannot call tools on a server whose own space (`ORACLE_TENANT_ID`) is private. The server must know that it is:
set `ORACLE_PRIVATE_SPACES` on every server that holds the space's token, also on one that only passes MCP calls on.

The store is one LanceDB folder per space, `<data dir>/private-vectors/<space id>/`. It opens only for a call that showed
the space's own token. The folder and `private-vectors` must be real folders of the server's user with mode 0700. `data
export` skips them.

## Why it fails closed

A space that is private but has no token would otherwise be open to anyone who knows its id. With no entry of its own
the request is refused (400, `private space "relic" has no token configured`), and the `*` token cannot open it,
because `*` is handed to many clients. An explicit list was chosen over "every space that has a token" because the
implicit rule would hide existing company spaces.

## Notes that have no vector: embed a space again

Two cases leave notes of an OPEN space without a vector, and nothing runs again by itself:

- a private space is opened (taken out of `ORACLE_PRIVATE_SPACES`): the jobs that ended while it was private stay ended;
- a server from before #3436 completed the jobs of a named space's notes without a vector. A plain index run leaves an
  unchanged note out, so it does not queue them.

One command per space and per model embeds them:

```bash
curl -X POST http://localhost:47778/api/v1/indexer/start \
  -H 'X-Oracle-Tenant: <space>' -H 'content-type: application/json' -d '{"model":"<model key>"}'
```

Add the server's own credential, and `X-Oracle-Tenant-Token` when the space has a token. The model keys are in
`GET /api/v1/indexer/config`; with no `model` it takes one by itself. `GET /api/v1/indexer/progress` shows how far it is.
It embeds every note of the space that this command did not embed before, so the first time that is the whole space. A space
that is still private is refused (409).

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
