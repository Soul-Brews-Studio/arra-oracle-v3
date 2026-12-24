# Building the index again from the note files

The database is an index of the note files. When it is lost, or on a new machine, one index run per space makes it again from `ψ/`. For that
a file says itself whose it is and what replaced it.

Only what is in a file comes back. Notes stored without one (`POST /api/doc`) are in `oracle.db` alone, for some spaces that is every note: a backup of the
database is their only copy. The dry run of [the move](./private-spaces.md#where-a-private-spaces-notes-are-on-disk) says how many there are, by space.

## What the server writes into the head of a note file

| Line | When |
| --- | --- |
| `arra_space: <id>` | A space other than `default` wrote the file. A file of the default space has no such line. |
| `arra_private: true` | That space was private on the server that wrote it. |
| `arra_superseded_by: <id>`, `arra_superseded_at`, `arra_superseded_reason` | A person or a tool marked the note as replaced. Taking the mark away takes the lines away. |

Only the server writes them, from the space of the call. What a caller's own text says under these names is taken out. A line typed by hand can
only close a file to others: it opens nothing, and alone it moves nothing into a space. The move of older notes takes a file with such lines home when a tool of that very space has a note on it.

Whose a file is: its folder says it (`ψ/tenants/<space>/`, a private space's project), else its head, else nobody, and then it is a note of the shared
folder. A run of another space leaves the file out and counts it.

## The steps

0. Only after the move is finished. Before it the way back is the backup of step 1 of [the move](./private-spaces.md#steps-for-a-server-that-has-private-spaces-and-older-notes):
   nothing in the file of an older private note says whose it is, only its row does, so without the row everybody reads it.
   Not even a start before that: a server that starts on a new database opens those files at once, with no index run.
   Finished means: `privateNotes` is gone from `GET /api/health`, or what step 5 there names is all that is left of it: no file is `left` or `unsure` any more.
   `quotes` may stay: these are open, and finished when you have looked at each.
1. Copy the whole `ψ` folder, with the hidden file `ψ/tenants/.private-since` (below).
2. **Before the first run or start**, set `ORACLE_PRIVATE_SPACES` and the tokens as they were ([private spaces](./private-spaces.md)), in the shell of the runs too.
   A run without the list stops where a private space has its folder. Where none is left, a file that calls itself private is in no index and nobody reads it, but an old hand-off that names no space is open.
3. The default space first: `ORACLE_REPO_ROOT=<the folder that holds ψ> bun run index`. A run that finds no note there stops and says so, and so does a first run that is told its folder with `--repo-root` only. A private space's run leaves what says nothing of itself in the shared folder to it, also when it comes first.
4. Then the commands the last line names (`Still to run: ... ORACLE_TENANT_ID=<space> bun run index; ...`), until that line is gone. Copy each whole: it has the list of private spaces and the folders in it.

What a run says at its end, and what to do:

| It says | Do |
| --- | --- |
| `Left for <space>: n` | Nothing: those files are for the run of that space. |
| `n file(s) say that they are private ..., and this server does not know their space as private` | Start with the setting it prints, and a token for the space. Then its run. |
| `n file(s) say that they are a note of <space> and do not lie in its folder` | Look at them, then the `mv` commands it prints. |
| `n file(s) say that they are a note of <space>, do not lie in its folder, and a note it stored is on them` | No `mv`: the move takes each home with its note, steps 3 and 4 of [the move](./private-spaces.md#steps-for-a-server-that-has-private-spaces-and-older-notes). |
| `n file(s) say that they are private, and not clearly whose` | Look at them. Folder and head name two spaces, or no space is named. |
| `n new file(s) of the shared folder say nothing of themselves: left to the default space` | Nothing: its run takes them. A note for the private space goes into its own folder. |
| `n note(s) replaced by one that is not here` | Nothing: they keep the mark. |
| `n hand-off(s) or finding(s) of a trace name no space` | Look at them (`notes move-private-files --names`). One that may be open gets a name with a date two days ahead. |

Names of spaces and files are printed for the owner only: a run on the machine, or with the master token. A space's own run over HTTP gets the numbers.

## `ψ/tenants/.private-since`

One line, a time: since when the private spaces of this server have had folders of their own. A hand-off or a finding of a trace in a shared folder names no
space. From before that time it may be a private space's and is closed to everybody; a later one is open. The time is in the database, and in this
file, so that a new database knows it.

- The server, or an index run, writes the file when it is missing and the database has the time, and never writes over one that is there. No tool, route or vault
  sync writes it, and the vault does not carry it: it speaks of one folder. Written anew it is as old as its line, unless no note here is older: then this is a copy (below).
- A new database takes the time from the file. A database that holds anything older does not, for there the file came from somewhere else.
- Both there and different: the later time counts, because it closes more, and the run says so.
- A file that cannot be read, has no time in it or a time that lies ahead counts as none, and the run says so. Take it away, and the server writes it anew.
- A name from before the time, by the clock of this machine or in UTC, stays closed whatever time its file has: an editor, a checkout or a sync tool
  gives it a new one. A finding's name has only a day: the whole day counts as before. West of UTC the hand-offs of the first hours after it do too.
- In a copied or cloned folder every file has a new time of its own, so only the names say when something was written. What was written less than
  about 14 hours after the time (a finding of a trace: that day and the next) stays closed there and is counted.

## What does not come back

- That a file the move left (`left`, `unsure`) is closed: it names no space, so the default space has it then, open. If it is a private space's, type `arra_space: <space>` and
  `arra_private: true` into its head before the rebuild. It is closed to everybody else then, and the run for that space prints the `mv` that brings it home. With the old database still there the move does it, and the note keeps its id and tier.
- A note of the default space with exactly the text of a private one that was moved: its run takes it for the old copy of that one, and `In no index yet: default 1` stays. Add a line to it, then its run takes it.
- What is in no file: traces, logs, sessions, and vectors (a vector index run makes them again).
- Notes in no file: stored with `POST /api/doc` (`arra-cli import-obsidian --create-new` too), or brought in with `arra-cli import`.
- Ids. A note of a named or private space comes back as `<space>:<its id>`, and in every space one with `##` headings comes back in parts, `<its id>_0`, `<its id>_1` and so on. One whose
  file has no `arra_id` in its head (an older build stored it over REST) gets an id made of the file's name. What kept the old id, a link or a plugin's own list, does not find the note by it.
- A change of a note's words, type or concepts with `PUT /api/learn`, `PATCH /api/doc` or `POST /api/doc`: it is in the database only. The run brings what the file says.
- A mark set before this build. Marking the note again as replaced by the same note writes it into the file.
- The mark of a note whose file holds more than that note, and one from a call that came neither from the owner nor with the token of the note's space (the owner makes it again, then the file has it). The answer of the call says `file_marked: false`, and why.
- Whose an older note of a named space that is not private is, when it lies in the shared folder: it has no line, so the default space has it too.
