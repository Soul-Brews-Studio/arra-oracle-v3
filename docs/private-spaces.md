# Private spaces

A private space is a space that stays out of sight and out of reach unless a request carries its own token. It was
made for the `relic` space (session titles and memory notes, #3374) but works for any space id.

## The rule

Two environment variables, both set in the SERVER environment only:

- `ORACLE_PRIVATE_SPACES`: a comma list of space ids, for example `relic`. `default` and `*` can never be private;
  they are ignored with one console warning. A space that is taken off the list again reads its notes when the `.gitignore` in `ψ/tenants/<space>/` and the line `arra_private: true` in the heads of its files are gone; until then nobody does.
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
  local check refuses it. Proxied tools are enforced again by the upstream server, which is the real gate. On a server with a private space a call with an empty or null `tenantId` is refused, one for the default space too (an older build took it as left out): leave the argument out for the default space.
- `POST /api/indexer/vaults/ingest` never writes vault notes into it (403), and a body-named space needs its token.
- A file it owns (its row, `ψ/tenants/<id>/`, its project, any name of that file) opens and moves through no other space's row.
- Indexer, reindex, the Huginn sweep and the JSON/CSV export with no header cover the default space only, so they never
  read or erase a private space.
- A named space that is not an admin indexes its own projects only (the projects under its owner name): `POST
  /api/indexer/reindex` with no path, the picks of `POST /api/indexer/vaults/ingest`, and the reindex of `POST
  /api/vault/sync`, with that space's own token. Every project under the root is an admin's run, and so is a sync of the vault or a
  scan of the server's files.
  A project is the space's own by its name and by where it really is: a `ψ`, or a directory inside it, that is a
  symlink into another project's vault (or out of the root) is left out of such a run. Hard links are not seen.
- Every index run, an admin's and `bun run index` too, reads only what really lies in its vault, and a private space's
  vault only for that space's own run (`src/indexer/vault-scope.ts`), started above the project: one started in the project's own folder leaves its pages out. A project's `ψ` is read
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
  holder is never timed out: a store call that never returns blocks these writes until the server is restarted.
  A second server process on the same LanceDB or proxy store is not held back.
- The stored stamps are read on every call. sqlite-vec and LanceDB read them by id. A store that cannot (the proxy
  store) is read whole instead, once per call however many ids it brings, when it can prove it gave every row: its
  stats give a real row count, the store holds fewer than 1000 rows, and the export answers exactly that many rows,
  each id once. The 1000 counts every row of the store, the vectors of indexed documents included, not only a
  plugin's. The read asks the service for `GET /vectors/export?limit=N&fields=metadata`; a service that ignores `fields`
  answers the full export, which works the same and costs more.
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
- Plugin code runs with the server's full rights. These checks stop mistakes and input that came in with a request (an id,
  a metadata value, a document); they do not hold back a hostile plugin. Install only plugins you trust.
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
- A plugin SIDECAR (its `server` block, not an embedder or vector plugin) receives the whole request, as sent.
- A plugin's own code is outside any host check.

So an admin who installs a plugin on a server with private spaces is deciding where that text may go. Index scripts are outside this rule.

## Named spaces that are not private

Changed for every server with named spaces: an index run for default no longer stores the notes another space wrote into a shared
folder, so default no longer finds the long ones, and reads such a file by path as "File not found". The space itself has them.

## Where a private space's notes are on disk

- Every file a tool writes for a private space (learn, research note, tier tools, trace finding, handoff, distill) is in
  `ψ/tenants/<space>/`, named `<date>_<8 hex>`: no word of the note is in a file name. The folder holds a `.gitignore`
  that covers all of it. Any other named space has its handoffs and trace findings there too. The head of each file says whose it is,
  so an index can be built again from the files alone: [rebuild-from-files.md](./rebuild-from-files.md). Only after the move is finished. Before it the way back is the backup of step 1.
- A private space gets a NEW note only through its own folder or through a tool call, never by dropping a file into the shared folder and indexing.
  A note written by hand for it belongs into `ψ/tenants/<space>/`: a new file in the shared folder is the default space's, whichever run comes first.
- Reading by path, the inbox, the scan and verify show a caller only the files of its own space. The default space, also without a token, never
  sees a private space's file, also one written into a shared folder by an older build: its row or its trace says whose it is.
- Vault sync, migrate, pull, share, the arra index, `okf export` and `scripts/vault-rsync.sh` leave these files out: [private-vault.md](./private-vault.md).
- An id a private space chooses for a note may not look like one an index run gives: `learning_...`, `retro_...`, `resonance_...`, `distillation_...`, a date in front, or `idea` where another space has an `idea_1`. Over REST that is a 409 (`Learning id unavailable`), in a plugin's `host.documents.learn` `File already exists: <id>.md`, though there is no such file: choose another one.
- A tier move that cannot be written in the note goes to the space's own `tier-overrides.json`. No note of a private space is queued for the shared vector store; a job that is there anyway gives no text.
- A plugin that serves a private space and calls this server back over HTTP must send `X-Oracle-Tenant`, else the call fails. The host calls (`ctx.host.*`) need nothing.
- The session tools and `oracle_dig` with sessions read this machine's transcripts: the owner or an admin only.

Files an older build left in the shared folders are moved by hand, once, with the server stopped. A moved note keeps its id, but its file has a new name without words. What kept the old file name reads the note by its id, or searches once for the new one; a link `[[old name]]` in another note finds nothing any more.

```bash
bun run src/cli/index.ts notes move-private-files                          # counts per space, changes nothing; --names lists the files and the old handoffs, --full-backup <dir> tries that backup
bun run src/cli/index.ts notes move-private-files --apply --backup <dir> --full-backup <dir>   # its own backup, then file by file: copy, check, rows, remove
bun run src/cli/index.ts notes undo-move --backup <dir>                    # checks the backup, changes nothing; --apply --full-backup <dir> puts it back
```

Set the same `ORACLE_PRIVATE_SPACES` as the server's in the shell. `--apply` is refused while anything has the database open. It can be stopped and started again; an edit made meanwhile is kept. With each file go its tier entry and, in the
same step, the rows other spaces hold of it from earlier index runs; no index run is needed for that. The ids of such rows also leave
the search and read records of other spaces (`GET /api/logs`). A note an older build distilled
from a private space's trace goes to that space too. A file is moved only when it has the text of the note, its
id (`arra_id:` in the head; under another name also something of the note) or the two lines of step 3 below in its head, never for its name alone. Copies are found by path, id and words, whatever the vault setting is. Last, the vectors of the notes and copies that have a row go out of every vector store on this disk and every configured one, and a SQLite store is
rewritten, so that the text is in none of its bytes. If a store does not answer, the command says NOT FINISHED and prints itself once more, with a new folder for its backup: that
finishes it. A LanceDB data file may keep bytes of the text until its model is built again.
The move's own backup has no vectors, the backup of the whole server has those of a SQLite store. After an undo a vector index run makes those of the default space again, and none for a space that is private.

To undo, stop every program first: the server and every MCP process. Then `notes undo-move`. Several moves are undone one by one, the newest first, each with its own backup; another order is refused. It keeps the replaced database in `<backup>/replaced-<time>/`, with everything stored since; its dry run says how much that is, and how many notes of each space were changed since: words, tiers, moved files edited by hand. An index run of this build brings back what has a file. The copies the move made stay in `ψ/tenants/<space>/`: move again before an index run for that space, or its notes get a second row for good. An older build does not read `ψ/tenants/`: what the private spaces stored since is found again only when this build is back and runs the index for their space. It needs no database, and puts one back over a damaged one: then nobody can be asked whether a program has that one open.
By hand the order matters: first move `oracle.db-wal` and `oracle.db-shm` away (SQLite would replay them into the old database), then put back `oracle.db`, `files/`, `vault-files/` (into the vault repo) and `tier-overrides.json`.

**Three answers, never a fourth.** What is certainly the private note's is moved or taken out. What only may be (a file on the note's path with
other words and without its id, that id in the head of a page with nothing else of it, a second file with the text, a page with all of the text among words of its own, a distilled note whose trace does not say whose it is, a handoff in
the shared inbox or a trace's finding from before this build with no owner on record) is
CLOSED: no search, list, read, map or number of anybody shows it, from the start of this build, before any move (totals over every space, numbers and times only, no names, are in `GET /`, `GET /api/health`, `pending_jobs` of `GET /api/stats`, the files per vault of `GET /api/indexer/vaults`, and the `freshness` of `GET /api/vector/health` and `GET /api/vector/status`, which has the time of the last stored note too). It stays where it is and is counted as `unsure`. When a page of yours is gone, or lies in a project's folder this server does not see, and a file with a private note's words lies under its name in the shared folder now, no run takes the rows of your page out for that; they are open when the head of that file names another note (`arra_id`), else closed and counted. To end it, type whose it is into its head (step 3 below).
A page of your own that is closed for its words: take the lines of the private note out of it and index it again, or learn its text anew (`oracle_learn`). What is stored then is open, what was stored of it before stays closed and counted. One with a copied `arra_id:` line: take that line out and index again. A handoff of yours: give it a name with a date two days ahead (on a machine whose clock is behind UTC the ones of the first hours after the update need that too).
A row or file of its own that has some words of a private note, and a source to show (its file, also in the folder of a project, a joined hub, the folder `arra mine` read), may be a public page the
note quotes: it stays OPEN and is counted as `quotes`. A mined row from before this build has no folder on record: closed until that folder is mined again. All of a note is nine tenths of the words it was given, line by line; the title and the last line a tool writes around them do not count. Not known again, so open and not counted: a page that has the note in other words, in capitals or with a mark (`> `, `- `, `1. `) before every line, a copy under another name of a note of less than about 40 letters or of a few short lines, and a copy of a note a plugin stored without a file.
Only the notes of a private space that have a file, or had one, are compared with other people's pages: what has none may be made of these very pages. A page in another place that has only the name of a note, and no line of it, is yours and open, also when that space changed or deleted its note since. Only when nobody can say any more what the note said (its words were changed or deleted, and its file is gone or was edited by hand) is such a page closed and counted. The words, the name or the project somebody gives an open row of yours (`PUT /api/learn/:id`, `PATCH /api/doc/:id`) close it to nobody: put it right the same way. A name or a project in a private space's ground is refused there.

A file is judged by where it lies first: in a private space's folder or project it is that space's, and rows others
have of it are closed and `unsure` (of a page in an inbox, a crew's folder or the notes on a repo of such a project only while that page is there: the row does not say whose it was). A private space's copy of a page of yours closes nothing while yours is there: after an edit, run its folder again. In nobody's ground, where only INDEX runs know the file, the order of their rows decides; these are rows from before this build, a private space's run makes no new one there. The private space had it first, or it cannot be proved: closed, `unsure`.
The default space did: its own, open, and the dry run lists it by name (on a screen or with `--names`). Look at that list before you move.
In nobody's ground, where a TOOL of a private space has a row on the file, it is closed to everybody but that space, whoever else has a row: no row, hash or word proves who wrote it. Only a row from before this build, or one brought in with `arra-cli import` (on a disk that keeps the spellings of a name apart, as Linux does, also under another spelling), can do that: a private space's token writes to that space's own folder, and what it says of another file is refused, or kept in its trace as a file it found.
A note of the default space that an old private index row names too is closed for the default space as well once an edit has taken the last proof
that it wrote it: nobody can tell it then from a private note. The dry run lists both kinds as groups of their own (the number always, names on a screen or with `--names`) and says how much each private space closes; nothing is deleted.
Look into one and give it back: `<prints the master token> | bun run src/cli/index.ts notes give-back <file> [--undo] [--apply]`, one file per call. The entry (file, when, who) stays. The file is closed again when it comes to lie in a private space's folder or project, when its head or its words say it is one's, when it is moved or renamed, or when another row of a private space comes onto it (an import or an older build; a private space's own token cannot do that). Who has a shell on the machine and can read the token or write the database can do it anyway: the token guards against a slip and against agents without it, not against the owner's own account.

An index run also takes out copies of a private note it meets in a shared folder. It knows a space is private only from
`ORACLE_PRIVATE_SPACES`, so `bun run index` and `arra mine` in a shell need it too, and stop without it where the server wrote its list down or a private space has its folder. A file with exactly the text of a private note counts as that note only when a tool learned the note into this database before this build. A hand-off, a finding, a later note, and any note after the index was built again from the files is known only by its head: never paste private text into a shared folder without it.

**What this does not take back.** Text that was already pushed to a vault repo, sent to the shared vector store, read by
someone, or copied into a backup stays there. Git keeps a tracked file tracked, whatever `.gitignore` says. The vectors of a row that a run, `mine` or the move takes out because it is a copy or closed are found by nobody from then on, and `vectors` counts them until step 4 took them out of the store. When a note has such an id again, or a closed row is open again, the words beside a vector decide: one that says what the note does not say now stays hidden, and the next index run asks for a new one; until that is made the note is found by its words, not by meaning. The file, the tags and the project shown with a vector of such a note are the ones it has now; step 4 also takes out a vector that was stored with others, and asks for a new one. Any other vector whose note has no row any more is not known to the move: it stays in its store and may still be found by search, by anybody, until it is taken out. So is a vector of an older build whose note has got other words since, while no embedder ran: until the note is embedded again. Old lines of the search log (`GET /api/logs`) may name the id of a note whose row is gone for good: nothing says any more whose it was.

## Steps for a server that has private spaces and older notes

The server is fixed only after the last step. **No index run and no vault sync before that**: a run of an older build makes
copies of these notes, one of this build for a private space gives them a second row for good, and a sync sends them out.

1. Make a named backup of the whole server, in no git repo: `oracle.db` and `vectors.db` as SQLite online backups, the notes folder as `ψ/`, the auth and content-type files, `SHA256SUMS` of all of them, and a `README.md` with the way back. Read it back: both open and pass `quick_check`. `--apply` of the move and of the undo starts only with it (`--full-backup`) and looks for
   itself: every file is as `SHA256SUMS` says, and every note, note file and outgoing vector of now is in it. So make a new one when anything was stored since, and before an undo.
2. Stop the server and every MCP process of the older build: what one of them writes for a private space after the first start of this build lies open in the shared folder. Then
   start this build with `ORACLE_PRIVATE_SPACES` set. Soon after it the log and `privateNotes` in `GET /api/health` say how much lies outside: rows of other spaces, and files in shared folders. Numbers only.
3. Stop the server and every MCP process. Dry run of the move (above) with `--full-backup <dir of step 1>`: it says why that backup will not do, or prints its numbers and the server's in two lines. Compare them. Read its `LEFT` lines too: `--names` lists the files; look at them by hand. A file listed as `left` or `unsure` names no space, and a rebuild from the files opens it to the default space. If it is the private space's, type `arra_space: <space>` and `arra_private: true` into its head now:
   step 4 takes it home with the note that is stored on it. What other indexes have of that file is closed with it from the next count on (a start, an index run, health within ten minutes), and also when you put the file into the space's folder yourself; the move takes such rows out. Typed after step 4: steps 3 and 4 once more, with a new backup folder. One with no note on it, a hand-off too, is closed to all others then, and the index run for that space prints the `mv`. If it is yours, give it a name of its own, with no line of the private note in it.
4. The move: `--apply --backup <new dir> --full-backup <dir of step 1>`. If it ends with NOT FINISHED, run the command it prints before step 5; if it was stopped, the same command with a new `--backup`. On the server itself without `--data-dir`; with it the configured stores are not asked, and `vectors` stays until the command the move prints has run.
5. Start the server and look at `GET /api/health`. Finished: `privateNotes` is gone, or only two things are left in it. `quotes` may stay: these are open, and finished when you have looked at each. `unsure` may stay when the dry run has no `left:` file any more: a note whose file is gone (`not on disk`; when you know that it is), or a row listed by its id, which stays closed. `counting` means wait, `not counted` means look at the log; `unsure`, `quotes` and `handoffs` say how much a person still has to look at. It is counted again when health is asked: after 30 seconds while something is left, after 10 minutes when nothing is.
6. Index runs again, the default space's first: a private space's run leaves every new file of the shared folder to it. A run that ends with `Refusing to delete ... docs` has stored nothing and deleted none of your pages: leave it at that. The pages of your projects come with the button on the ψ Vaults page; an index run of the notes folder reads none and leaves those that are there.
7. Only if an older build ran on this server again, with or without `undo-move` before it: When you come back from an older build, write the present time into `ψ/tenants/.private-since` before you start this one: what the older build wrote in between is closed and counted then.
   In the folder that holds `ψ`: `date -u +%Y-%m-%dT%H:%M:%S.000Z > ψ/tenants/.private-since`, and leave the file there. The hand-offs of the default space up to now are closed with them; one that may be open gets a name with a date two days ahead. Then steps 3 to 6 again.

Tried on a copy of a real server, about 1,250 notes, two private spaces, 20 files to move: the new build alone changed no answer, only one space's search log no longer names a note of the other; the move took under 10 seconds and left nothing behind; the undo brought back every row and every file, and the older build answered as before; a move killed half way was finished by the same command, and the undo from its first backup brought everything back as well. The vectors of the private notes did not come back (above).

## What is NOT private

- **Skills.** The skills shelf is one shelf for every space: whoever reads it reads all of it. Put no private text in a skill.
- The list of plugins, tiers and menus, and the names of the tiers. Session transcripts of this machine: the owner's.
- What a plugin keeps in its own tables: ask its author.

A private space is searched by keyword only. A vector store of its own (not in use yet), what a worker sees of a
note, and how to embed a space again after it is opened: [private-vectors.md](./private-vectors.md).

## Why it fails closed

A space that is private but has no token would otherwise be open to anyone who knows its id. With no entry of its own
the request is refused (400, `private space "relic" has no token configured`), and the `*` token cannot open it,
because `*` is handed to many clients. An explicit list was chosen over "every space that has a token" because the
implicit rule would hide existing company spaces.

## What it does NOT protect

- The database file, and anyone who can read it. `data export` and the backup copy (`oracle.db.backup-*`) contain every space.
- In-process plugins that use `host.db`, and anyone who holds the server environment (the token is in it). A plugin that picks the rows of a space by itself, without `host.tenant.where()`, shows the closed ones too.

## Ops steps

1. Put `relic=<long random token>` in `ORACLE_TENANT_TOKENS` in the server env only: no `*` token, never in an MCP client config.
2. Set `ORACLE_PRIVATE_SPACES=relic` and restart.
3. Never `POST /api/tenants` for relic by hand.
4. Check: `GET /api/tenants` has no relic; `X-Oracle-Tenant: relic` without a token gives 400, with it 200;
   `X-Oracle-Tenant: *` gives 200 and no relic rows, with the master token too; `POST /api/connect/invites` with the relic
   header and token gives 403; `POST /api/indexer/vaults/ingest {"space":"relic"}` gives 403.
