# Remove notes from the database

`bun run src/cli/index.ts notes <command>`, run by a person on the machine that holds the data dir. No HTTP route and no
MCP tool does this. Every command is a dry run until `--apply`: it prints row counts per table and per space, never a title,
a text or a note id, and writes nothing into the data dir.

| Command | What goes |
|---|---|
| `clean` | rows other tables still hold for notes that are gone, and the text preview `learn_log` keeps of them |
| `empty-space --space <id>` | every note of one space. The default space must be named too: `--space default` |
| `remove --space <id> [--ids-file <file>] [<id> ...]` | the listed notes. One id of another space refuses the whole list |
| `strip-snippets` | the note text in old `search_log.results` rows, in every space. Ids, types and scores stay |
| `reclaim` | nothing: `VACUUM` gives the free pages back to the disk |

`--data-dir <dir>` picks another data dir. A superseded note is not a deleted note: its rows stay.

## Steps

1. Dry run, read the counts. If the server is writing, the dry run reads a copy of the database in the temp directory, so
   that needs as much free disk as the database.
2. Take a backup: `data export <dir>` writes one (`<dir>/oracle.db`).
3. The same command with `--apply --backup <file>`. The backup is opened first and refused when it is the live file, older
   than 24 hours, damaged, holds another number of notes in any space, or lacks what is about to go.
4. Read the counts printed after the run. Rows go 500 at a time with a pause between, so a running server keeps working. A
   run that was stopped half way is finished by running it again with a new backup.
5. Run the vector index if the output says so (below).
6. `reclaim`, then `reclaim --apply` with the server stopped. It needs free disk of twice the database size. Until then the
   removed text can still be read from the file's free pages.

To undo, stop the server and put the backup in place of `oracle.db`.

## Vectors

These commands do not open the vector store. The next `bun src/scripts/index-model.ts <model>` deletes the vectors of removed
notes. Vectors that only a named space's own run stored are not pruned by any run: `--force` rebuilds the collection without
them. The output counts both kinds.

## What stays

- The files. A note whose file is still in a vault comes back with the next index run.
- The logs: that something was learned, read, searched for or superseded, without the note's text. A search keeps its question.
- Everything of a space that is not a note, such as its memories, traces and settings.
- The backup, which holds all of it. Delete it when you no longer need the undo.
