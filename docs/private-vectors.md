# Private vectors (not in use yet)

Part of [private spaces](./private-spaces.md).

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

## A worker and the space of a note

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
