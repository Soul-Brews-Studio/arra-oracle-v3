# An arra of your own

`arra` remembers what you tell it and finds it when you ask. You type one word, `arra`, and then what you want. It needs no server and no account,
and nothing goes on running when it has answered. Your notes stay ordinary files on your own machine.

## The first minute

You need [Bun](https://bun.sh) 1.2 or newer.

```bash
bun add -g github:Soul-Brews-Studio/arra-oracle-v3#delta
```

To get a newer one later: `bun update -g arra-oracle-v3`. (The first line, typed again, changes nothing: Bun stays with the one it has.)
From a very old one, first `bun remove -g arra-oracle-v3`, then the first line again. Your notes and the index are not touched by either.

To try it without installing anything, type `bunx --bun -p github:Soul-Brews-Studio/arra-oracle-v3#delta arra` wherever this page says `arra`.

Give it a folder of notes, ask, and tell it something:

```text
$ arra ~/notes
I live in ~/arra: what you tell me is kept there. Your folders are only read.
Read ~/notes: 54 notes.
$ arra "where is the spare key"
The spare key is with Auntie Muai.
   ~/notes/2026-03-05.md, 5 March
$ arra remember "The well is dry."
Kept.
   ~/arra/told/2026-12-25_the-well-is-dry.md
```

`arra` alone says what it knows. At a terminal it then waits: type line after line, without the word `arra`. An empty line leaves.

## The words

| You type | What happens |
| --- | --- |
| `arra` | what I know, how I search, the line for an agent; then the prompt |
| `arra ~/notes` | I read this folder, now and whenever something in it is new. `arra ~` reads your home folder |
| `arra "where is the spare key"` | the words of the note that says it, its file and its day |
| `arra remember "..."`, `arra จำไว้ว่า ...`, `arra จดไว้ ...` | I keep it, as a small file of its own |
| `arra forget that`, `arra ลืมอันนั้น` | takes out what you told me last, or the note I showed last, and prints the line that brings it back |
| `arra forget ~/notes` | I read this folder no more and forget its notes. The files stay where they are |
| `arra again`, `arra เริ่มใหม่` | a new index from all files, for when something seems wrong. What it knows of the meaning of a text is taken over when text and model are the same; `arra again --all` asks for all of it anew. That is the way out when a meaning was kept wrong but looks sound: such a one is taken over too. `arra again --back` takes the one of before. `arra again --tidy` shows the older ones and, when you say yes, moves them to the Trash |
| `arra pack ~/notes`, there: `arra <file>` | brings notes to another machine |
| `arra friend`, `arra friend me` | how far you can trust me, measured on your machine; and with questions of your own |
| `arra help`, `arra ช่วยด้วย` | this list, shorter |

- **Quotes.** A question needs none, as long as no letter in it means something to your shell: `?`, `'`, `*`, `(` and `!` do. With quotes it is always right.
- **The older commands come first.** `arra list of guests` runs the command `list`, as it always did; `arra "list of guests"` asks. `arra --help` names them.
- **A slip costs nothing.** `arra agian` is answered as a question, with a line that says there is also `arra again`.
- "ask", "please" and "tell me" before a question may be typed or left out.
- At the prompt the arrow up brings back the last line, and Ctrl-C stops the work on a line, not the prompt. Several lines that you paste are one text:
  after `remember` they become one note.

## What an answer looks like

It shows the words of a note, with its file and its day. It never writes an answer of its own.

```text
$ arra "where do I park at work"
ตั้งแต่เดือนนี้ที่ทำงานย้ายที่จอดรถไปหลังตึก B ช่อง 40 ลานหน้าตึก A ปิดซ่อม
   ~/notes/2026-08-04.md, 4 August
Before that, on 8 April: ที่ทำงานจอดรถได้ที่ลานหน้าตึก A ช่องหมายเลข 12

$ arra "ใครซ่อมท่อประปา"
I am not sure. This comes nearest:
   The plumber is Khun Daeng, 02 555 0134. He also comes on Sundays.
      ~/notes/2026-03-22.md, 22 March

$ arra "what is my passport number"
I found no note about that. The nearest I have:
   Our car is a silver Honda Jazz, number plate 4471.
      ~/notes/car.md, 5 March
```

When something changed since, the newer note comes first and the older one stands under it.

## How sure an answer is

| It says | It means |
| --- | --- |
| the words of a note, with file and day | a note says this |
| "I am not sure. This comes nearest:" | a note is about something near it. Read it before you believe it |
| "I found no note about that." | nobody told me. Under it the nearest note may be shown, and it is called that |

A program like this does not know when it does not know. How often it is wrong when it sounds sure is not promised here, it is measured: `arra friend` tells
made-up lives to throw-away memories on your machine, asks them hundreds of questions and counts. `arra friend me` lets you write down how you would ask for
five of your own notes, and every later `arra friend` asks these too.

On a Mac mini with `embeddinggemma`, December 2026, counted strictly:

| Asked | Answered right | Wrong when it sounded sure |
| --- | --- | --- |
| `arra friend`: seven made-up lives in Thai and English, 218 notes | 234 of 291 | 5 of 123 |
| two more lives, kept sealed until all rules were done, 60 notes each | 66 of 100 | 4 of 31 |
| 95 working notes that assistants had written, sealed questions too | 24 of 50 | 0 of 5 |

Expect the lower rows from notes of your own, not the first one. For the sealed lives the right note stood somewhere on the screen 64 of 72 times, and of 28
things that nobody had told, it said so 13 times, was "not sure" 12 times and sure of a wrong note 3 times. A question took 0.4 s.

An agent reads the notes itself and does better: Claude, asked the 50 questions of one sealed life through `arra mcp`, answered all 50 right, also the 14 where
the right answer is "I do not know". `arra` alone had 34 of these. Of the working notes the right one was among those it was given 33 of 38 times.

## Where things lie

```text
~/arra/
   told/                    what you told me, a small file for each thing
   ψ/memory/learnings/      what an agent kept for you
   from-<machine>/          what you brought from another machine
   .arra/                   my own: the index, made from the files and from nothing else
      arra.json             which folders I read
      put-aside/<day>/      what left the index, so that it can come back
      before/<time>/        the index of before each `arra again`. None is ever deleted by arra: `arra again --tidy`
```

- Everything in `told/` is plain text. Open it, change it, move it away: I see that at your next question.
- When `~/arra` is something else already, I live in `~/arra-notes`.
- On another disk: `mv ~/arra /Volumes/Big/arra`, then `ln -s /Volumes/Big/arra ~/arra`. When that disk is not connected I say so, and begin no new one.

## What it never does

- It never writes into your folders, and never moves or deletes a file in them.
- It starts no server, opens no port and leaves nothing running.
- It sends your notes and questions to no other machine. To find a note by its meaning it uses an embedder on this machine (Ollama, or a program that speaks
  like it), never one elsewhere. Without one it searches by words, and says so.
- It opens `~/Documents`, `~/Desktop` and `~/Downloads` only when you name them, or your whole home folder.
- It throws nothing away. What leaves the index is put aside, and the line that brings it back is printed.
- It does not say "I read everything" when something was left out. `arra ~/notes` says what was not read, and why: other kinds of files (pictures, PDF), hidden
  files, links, files over 2 MB, folders that programs fill, programs you cloned with git (of these only the notes in `ψ`), and notes of a private space
  that your shell does not name.

## For an agent

`arra` prints the line to type for Claude Code, the right one for your machine:

```bash
claude mcp add --scope user arra -- arra mcp ~/arra
```

The agent then has four tools: `ask`, `remember`, `forget` and `read`. What it keeps you find, too, with the words "an agent told me", and what you tell me
it finds. `arra mcp --read-only ~/arra` gives it only `ask` and `read`; `arra mcp --all-tools ~/arra` gives the long list of tools that a server has. Any
other agent that speaks MCP over standard input takes the same command: `arra mcp ~/arra`. `arra mcp <folder>` serves the arra that lives in that folder.
What seems to hold a key or a token is given to it with `[a key, not shown]` in place of the key (not so with `--all-tools`).

An agent may stay open all day. While it asks nothing it has nothing open, so `arra again` works beside it, and the next question is answered from the new
index. When something is wrong with the index, the agent is told what to type and goes on when that is done. (With `--all-tools` the index stays open: quit
that one before you start over.)

## On a machine that has an arra already

It stays as it is. A machine has one when a server answers at port 47778, when there is a database in `~/.arra-oracle-v2` or in the data folder that your
shell names, or when a server is named in your settings or your shell (`arra use`, `ORACLE_API`, `NEO_ARRA_API`). There `arra search`, `arra learn`,
`arra list`, `arra mcp`, `arra serve` and all other older commands go where they always went. The words above answer from `~/arra`, beside it. As long as you
have no arra of your own there, a mistyped word is an unknown command, as before: `arra ~/notes`, `arra remember "..."` or `arra friend` makes one.

This is looked at until your own arra is made, with one request to `http://localhost:47778/api/v1/ping`. No other request ever goes to a server that nobody
named. What came of it stands in `~/arra/.arra/arra.json` as `"apart": true`. When the other arra is gone one day, change that to `false`, and the older
commands answer from your own arra. An older command goes to the first of these that is there:

1. what is named for it: `ORACLE_API`, `--at`, the default server in a project's `.arra/config.json`, or a data folder (`ORACLE_DATA_DIR`);
2. your own arra, when you stand in its folder;
3. the default server of your settings, or `NEO_ARRA_API`;
4. your own arra, unless it is `apart`;
5. the server at port 47778.

## Another machine

```bash
arra pack ~/notes
```

This writes one file into your home folder, `notes-from-<machine>-<day>.arra-notes`, and prints the two lines to type next: one that brings it over, and one to
type there, `arra` with the place of the file. Its notes lie in `~/arra/from-<machine>/` then and are found like all others. When you take a newer pack of the
same folder later, only what changed is changed. What is private and what seems to hold a key stays behind. Whoever has the file can read it.

Nobody needs arra to open one: it is an ordinary `tar.gz` with the notes as they are, and a list of them in `arra-notes.json`.

```bash
mkdir opened
tar -xzf notes-from-mymac-2026-12-25.arra-notes -C opened
```

## To take it away again

```bash
mv ~/arra ~/arra-away
```

Now it knows nothing any more, and your folders are as they always were. What you told it lies in `~/arra-away/told`, as text, and `mv ~/arra-away ~/arra`
brings everything back. When Claude Code had it: `claude mcp remove --scope user arra`. The program itself goes with `bun remove -g arra-oracle-v3`. It wrote
nothing anywhere else, but for the files that you had it pack. (Bun keeps a cache of every program that it runs.)

## What it cannot do

- It shows words that somebody wrote. It puts no answer together from several notes, and does not count or calculate.
- Short notes, one thing each, are found best. A long one is found by its parts, and the lines that are shown may be the wrong ones of the right note.
- Without an embedder it finds only words that stand in the note: "car" does not find "Honda". `ollama pull embeddinggemma` is enough to change that.
- It reads `.md`, `.mdx` and `.txt`: no pictures, no PDF, no mail.
- It is for one person on one machine. A pack brings notes over once; nothing keeps two machines the same. For that there is the server and the
  [hub](./vault-hub.md).

## When it cannot do what you typed

| It says | What helps |
| --- | --- |
| "My index is damaged." | `arra again` makes a new one. Your notes are files and were not touched |
| "I may not write in ..." or "I may not read ..." | the line it prints opens that place. On a Mac it may be a switch in System Settings, and it says which |
| "The disk is full." | make room and type the same once more |
| "Another program has my index for itself just now." | type the same once more in a moment |
| "My index is open in ..." | starting over needs it alone. Quit what it names, and type the same once more |
| "HOME is not set here ..." | it does not know where your files lie: `export HOME=...` |
| something that does not help | `ARRA_VERBOSE=1 arra ...` shows what is below it |

`ARRA_EMBEDDERS=none` searches by words only; it can also name the address of an embedder on this machine. `ORACLE_PRIVATE_SPACES` names the spaces whose notes
are only read when you say so ([Private spaces](./private-spaces.md)).

## For programmers

The program is the server's app, called inside the process: `src/own/app.ts` hands a request to it as a function, so every rule of search and storage is the
server's, and no port is opened. `~/arra/.arra` is an ordinary data folder.

| File | What it does |
| --- | --- |
| `cli/src/cli.ts`, `cli/src/commands/own.ts` | an older command, or a word for the own arra; which of the two |
| `cli/src/lib/own-arra.ts`, `other-arra.ts` | which arra answers; whether this machine has another one |
| `cli/src/lib/name-arra.ts`, `make-arra.ts` | names it in the environment before the settings are read; makes it |
| `cli/src/commands/mcp.ts`, `src/own/agent-front.ts` | `arra mcp`: what an agent leaves open. It passes lines on, and starts the next one when there is a question |
| `cli/src/commands/own-agent.ts`, `src/own/agent.ts`, `agent-tools.ts` | what works for the agent and leaves again; its four tools; `keys.ts`: what they do not show |
| `src/own/hear.ts`, `near-word.ts`, `run.ts` | what was typed; which command is near; what is done with it |
| `src/own/prompt.ts`, `cli/src/commands/own-line.ts` | the prompt; each line in a process of its own |
| `src/own/start-page.ts`, `help-page.ts`, `agent-line.ts`, `say.ts` | the first page, `arra help`, the line for an agent, how places and days are written |
| `src/own/folders.ts`, `walk.ts`, `up-to-date.ts`, `meaning.ts` | which folders are read; what is in them; what is new since; the embedder |
| `src/own/vectors.ts`, `mend-vectors.ts`, `left-vectors.ts`, `keep-small.ts` | a vector for each note; those that were lost; those that a stopped removal left; their store does not grow |
| `src/own/tell.ts`, `forget.ts`, `put-aside.ts`, `again.ts` | what is told is a file first; taking out; what is put aside; starting over |
| `src/own/ask.ts`, `voice.ts` | the search, and how sure an answer may sound |
| `src/own/pack.ts`, `take.ts` | notes for another machine |
| `src/own/trouble.ts` | what went wrong, in words that say what to type |
| `src/own/friend/` | the made-up lives, and how `arra friend` counts |

Tests lie in `tests/cli/own/` and `tests/unit/own/`. They start the real program in a made-up home (`tests/_support/own-arra-kit.ts`) and refuse every request
to port 47778.
