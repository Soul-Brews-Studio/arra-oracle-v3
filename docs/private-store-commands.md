# Commands for a private space's own vector store

For a person, on the server's machine. No route and no MCP tool runs them. The settings are in [private-spaces.md](private-spaces.md#private-vectors).

## Before

1. Run them with the **server's own environment**: the same `ORACLE_DATA_DIR` (and `ORACLE_DB_PATH` if set), `ORACLE_PRIVATE_*`,
   `ORACLE_TENANT_TOKENS` and vector config. With another environment they look at another database.
2. Give the space's token in `ORACLE_TENANT_TOKEN`, or in a file closed to others (`chmod 600`) with `--token-file`. Never as an argument.
3. Every command is a **dry run**. It changes nothing until `--apply --confirm <space id>` is added.
4. Make a `data export` first. It holds the database and `vectors.db`, not the private stores.

`store` below is `bun run src/cli/index.ts private-store`. The output is counts only. Each `--apply` writes its start and end to
`~/arra-exports/private-store-audit.jsonl`: command, space, counts.

## Status (changes nothing)

    store status --space relic

Notes, vectors, how many notes have none, what is on the list, rows of the space still in the shared store, and why the last job stopped.

## Fill: embed the notes that were there before

    store fill --space relic
    store fill --space relic --apply --confirm relic

The notes without a vector go on the list, and the server's own job works it off, 16 at a time. Stop it at any time and run it again: it
goes on with what is left. It ends with the counts, and with exit code 0 only when every note with text has a vector, no other vector is
there, each row carries this space, and the shared store holds as many rows as before. A server that writes other spaces meanwhile
changes that last number; rows of this space there must never grow.

**Undo:** switch the space off (take it out of `ORACLE_PRIVATE_VECTOR_SPACES`, restart) and move `<data dir>/private-vectors/relic` aside.

## Move old rows out of the shared store

    store move-old-rows --space relic
    store move-old-rows --space relic --apply --confirm relic --side-file /safe/place/relic-rows.jsonl

It copies the rows of the space (id, text, metadata, vector) to a new file with mode 600, reads the file back and compares it with the
store, and only then removes the rows. If anything does not match, nothing is removed. **The file holds the notes' text**: keep it as
closely as the database, and delete it yourself once you no longer need the undo.

**Undo:** dry run first, then

    store undo-move --space relic --side-file /safe/place/relic-rows.jsonl --apply --confirm relic

It adds only rows that are missing, with their old vectors (nothing is embedded), and leaves out notes removed or moved to another space
since. The space must still be private and have its token.

Limits: it looks at the collections of the current vector config (also their `_entities` ones), not at removed or disabled models, and not
at per-space files under `tenants/`. It reads a whole collection into memory and refuses one with more than `--max-rows` rows (100000).
Removing a row does not scrub its bytes: SQLite keeps them in free pages until a `VACUUM`, LanceDB in old table versions until they are
cleaned. `data export` copies and whole-database backups made earlier still hold them.

## Backup

    mkdir -m 700 /safe/place/backups
    store backup --space relic --to /safe/place/backups/relic-1 --apply --confirm relic

It holds the store's lock (writes wait; a job that waits too long tries again at the next call), copies the folder to `<to>.partial`,
compares every file's sha256, opens the copy, and renames it. The target must be new, its parent closed to others, and outside the data
dir. A `.partial` left behind is not a backup. The copy holds no text, but a note id is made of the note's first words.

**Undo:** delete the backup folder.

## Restore

    store restore --space relic --from /safe/place/backups/relic-1
    store restore --space relic --from /safe/place/backups/relic-1 --apply --confirm relic

Only where the space has **no store**: move a store that is there aside first (`mv <data dir>/private-vectors/relic /safe/place/relic-old`).
A backup that was changed, not finished, or of another space is refused. After the restore **every note of the space is embedded again**,
because a backup cannot say which note was edited since; vectors of notes that are gone are removed. If the embedder does not answer, the
store is restored and the rest waits on the list: run `fill --apply`, or let the next call with the token go on.

A restore that was stopped leaves `<data dir>/private-restore/relic.partial`: move it away and run it again.

**Undo:** move `<data dir>/private-vectors/relic` aside, and the old folder back.
