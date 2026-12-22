# Remove notes from the database

`bun run src/cli/index.ts notes <command>`, run by a person on the machine that holds the data dir. No HTTP route and no
MCP tool does this. Every command is a dry run until `--apply`: it prints row counts per table and per space, never a title,
a text or a note id, and writes nothing into the data dir.

The first line of every run is `database: <real path> (from <where that path came from>)`. **Read it.** `--apply` needs
`--data-dir <dir>` typed: a shell without the server's settings would otherwise work on another data dir.

| Command | What goes |
|---|---|
| `clean` | rows other tables still hold for notes that are gone, and the text preview `learn_log` keeps of them |
| `empty-space --space <id>` | every note of one space. The default space must be named too: `--space default` |
| `remove --space <id> [--ids-file <file>] [<id> ...]` | the listed notes. One id of another space refuses the whole list |
| `strip-snippets` | the note text in old `search_log.results` rows, in every space. Ids, types and scores stay |
| `reclaim` | nothing: `VACUUM` gives the free pages back to the disk |
| `restore --from <export dir>` | the way back: the whole database, **every space**, becomes what the export holds (see Undo below) |

A removal also changes notes you did not name: a note marked as a copy of a removed one goes live again, and an older note
replaced by a removed one stays marked as replaced. A plugin table that refers to notes loses or unlinks its rows, and is
counted by name.

`empty-space` and `remove` take the exact space id, upper and lower case included. If another spelling of it holds notes, that
is printed with the count and not touched. `--apply` needs the id typed again: `--confirm <id>`.

**Files are not removed.** A note whose file is still in a vault comes back with the next index run. To remove it for good,
remove the file or keep it out of the index. The dry run says how many notes still have their file under the root of the last
index run; for the others it cannot tell.

A superseded note is not a deleted note: its rows stay.

## Steps

1. Dry run, read the database line and the counts. If the server is writing, the dry run reads a copy of the database in the
   temp directory, so that needs as much free disk as the database.
2. Take a backup: `bun run src/cli/index.ts data export <new dir> --from <data dir>`.
3. The same command with `--data-dir <data dir> --apply --backup <new dir>`. The backup is checked first and refused when it is not a data export,
   was made from another data dir or more than 24 hours ago, does not match its own manifest, is damaged, or does not hold
   the same notes with the same text: every note is compared by itself. A note edited since the backup means taking a new one. A bare copy of the database is
   refused: nothing says where it came from.
4. Read the counts printed after the run. Rows go 500 at a time with a pause between, so a running server keeps working. A note
   edited after the backup was checked is left as it is and counted as "changed during the run", and the exit code is 1: take a
   new backup and run again. Before `empty-space`, stop whatever writes to that space: a note written during the run stays, is
   counted, and the exit code is 1.
   A run that was stopped half way is finished by running it again with a new backup. **Keep the first backup too**: only it
   holds the notes already removed. Finish it soon: with more than 500 notes the pointer lists are emptied first, so until
   then the notes that remain are missing from them.
   If it says that a map file could not be removed, the notes are gone but that file still holds their titles. Make the file
   removable (it is in `<data dir>/.cache`), then run the same command again with a new backup, or `clean`.
5. Run the vector index if the output says so (below).
6. `strip-snippets` (dry run, new backup, `--apply`), if the output says that search_log rows still hold the first words of
   notes. Removing a note does not clear them.
7. `reclaim`, then `reclaim --data-dir <data dir> --apply` with the server stopped. It needs free disk of twice the database
   size. Until then the removed text can still be read from the file's free pages and its full-text index.

**If `reclaim` was killed or the power went, do not restore anything.** An `oracle.db-journal` beside the database holds what
SQLite needs to repair it, and it does so by itself when the server starts. Never move or delete that file by hand. A dry run
reads the repaired state from a copy; `reclaim --apply` and `data export` refuse while the journal is there.

Every `--apply` is written to `~/arra-exports/notes-audit.jsonl` (mode 600): who, when, command, space, counts before and
after, backup, result. A refused one is written too, also when it ends in an unexpected error. The "started" line comes before the first change, and without it nothing
is changed. A "started" line with no "finished" line is a run that was stopped.

## Undo

**A restore takes EVERY space back to the time of the backup**, not only the removed notes: every note, edit, memory, trace,
setting and log row written since, in any space, leaves the database. To bring back the notes of a run that was finished in two
goes, use the **first** backup: the later one no longer has what the first run removed.

1. Dry run. It checks the backup, and lists per table and space the rows written since it and the rows that come back:

   ```
   bun run src/cli/index.ts notes restore --from <export dir> --data-dir <data dir>
   ```

2. Stop the server, and add `--apply`. The files that are there (`oracle.db`, and `-wal`, `-shm`, `-journal` if present) are
   moved to a `before-restore-…` folder in the data dir, the backup is put in place, and it is checked: integrity and row counts.
   Nothing is deleted. Start the server when it says `result: done`.
3. **If it was stopped half way** (kill, power), do not start the server and do not move files by hand: run the same command
   again. A `before-restore-…` folder that holds an `oracle.db` has all the files that were there.
4. The `before-restore-…` folder is the only copy of what was written since the backup. Delete it when you have checked that you
   need nothing from it. It can hold notes you removed on purpose; `data export` leaves it out.
5. If the vector index ran since the backup, search by meaning misses the notes that came back: the restored database says they
   have vectors, and the store no longer has them. Run this for each model, twice:

   ```
   bun src/scripts/index-model.ts <model>
   bun src/scripts/index-model.ts <model>
   ```

   The first run ends with an error and names the missing chunks. The second one stores them and ends without an error.
   If notes were also edited or added since the backup, the store still holds their newer vectors, and these two runs do not see
   that: rebuild with `bun src/scripts/index-model.ts <model> --force` instead. It refuses a model that holds vectors of private
   spaces.

## Copies in the temp directory

While a server writes, a dry run reads a copy of the database in `arra-notes-dry-*` in the temp directory (mode 700). It is
removed at the end, also after Ctrl-C or a closed terminal, but not after `kill -9`: look for `arra-notes-dry-*` and
`arra-notes-backup-*` there and delete them. `data export` of an older build could leave `data-vacuum-*` there. The next run
names all of these it finds and does not delete them.

`data export` keeps its working copy in the folder you name. One that was stopped leaves that folder without a `manifest.json`:
delete the folder, it holds notes.

## Vectors

These commands do not open the vector store, and **the counts are only what `vector_index_manifest` records**. The next
`bun src/scripts/index-model.ts <model>` deletes the recorded vectors of removed notes. Not recorded, so neither counted nor
removed by that run: a vector stored by `oracle_learn` as the note was written, or by the job queue. Vectors that only a named
space's own run stored are not pruned by any run either. `bun src/scripts/index-model.ts <model> --force` rebuilds the
collection without all of these. The entity collections hold entity names of notes, not their text; no run above touches them.

## The 3D map

The server keeps the last map of each space in `<data dir>/.cache/map3d.<db file>.<space>.json`, with the title and path of every
note. Every removal drops the file of its space, also one by the indexer or a deleted learning, and the server builds a new one.
`clean`, `empty-space` and `remove` count and remove files that still name removed notes. A build that was already running in
the server when another process removed the notes can still write the old names; `clean` finds that file later.

## What stays

- The files (see above).
- Backups and exports: no command touches them, and they hold note text. The indexer writes `oracle.db.backup-*`,
  `oracle.db.export-*.json` and `oracle.db.export-*.csv` beside the database; `data export` also copies the map cache.
- The logs: that something was learned, read, searched for or superseded. A search keeps its question. **Search rows written
  by older builds hold the first words of notes until `strip-snippets` has run.**
- Everything of a space that is not a note, such as its memories, traces and settings.
- The backup you took, which holds all of it. Delete it when you no longer need the undo.
