# Thai NLP (optional): OpenThai2.0-NLP-Core-Lite in Bun

arra can run [OpenThai2.0-NLP-Core-Lite](https://huggingface.co/iapp/OpenThai2.0-NLP-Core-Lite)
(iApp Technology; code Apache-2.0, model CC BY-SA 4.0) for two jobs its built-in Thai handling
cannot do:

| Switch | What it does | Where the model runs |
|---|---|---|
| `ORACLE_THAI_NER=1` | Finds people, organisations, places, facilities and laws in Thai documents and links documents by them (entity links + pointer index). A Thai query that names one finds and boosts those documents. | A background worker, every 10 min |
| `ORACLE_THAI_CHUNKS=1` | Cuts long Thai lines into vector chunks between sentences instead of every 800 characters. | Before chunking, at index time |

Both are off by default. Search never runs the model: the query side uses `Intl.Segmenter`.

## Install

```bash
bun scripts/openthai-fetch.ts            # into ~/.arra/openthai, or --dir <path>
export ORACLE_OPENTHAI_DIR=~/.arra/openthai   # only if not the default
export ORACLE_THAI_NER=1                  # and/or ORACLE_THAI_CHUNKS=1
```

The script downloads the package's wheel from PyPI, checks its sha256 and every model file's sha256
against the model's manifest, and installs `onnxruntime-node` beside it. Nothing is added to arra's
own dependencies: onnxruntime-node is about 300 MB. No Python is needed.

`GET /api/health` shows `entities.thaiNlp` (installed, switches) and `entities.thaiNer` (last sweep).

| Variable | Default | Meaning |
|---|---|---|
| `ORACLE_OPENTHAI_DIR` | `~/.arra/openthai` | Model folder |
| `ORACLE_THAI_NER_INTERVAL_MS` | 600000 | Time between NER sweeps |
| `ORACLE_THAI_NER_LIMIT` | 200 | Documents per sweep (newest first) |

## How it fits

```
 index time                              background (ORACLE_THAI_NER=1)
 ----------                              ------------------------------
 doc -> chunker --(ORACLE_THAI_CHUNKS)    thai-ner worker
          |   reads oracle_thai_segments     | Thai docs with no cache, or re-indexed since
          v                                  v
       FTS + vectors                     OpenThai (own Worker thread)
                                             | PERSON ORGANIZATION LOCATION FACILITY LAW,
                                             | Thai letters only, title-less form too
                                             v
                                         oracle_thai_entities -> entity links + pointers
 search time
 -----------
 query -> Intl.Segmenter word n-grams -> entity keys / pointers -> candidates + boost
```

- `src/nlp/openthai/`: the Bun port of the model's runtime (character graph, word cuts, tower,
  sentence and NER heads, BIO decoding). On 417 vault texts it gave the same words, sentences,
  clauses and entities as the Python package, at the same speed (4.4 s vs 4.5 s).
- The model runs on its own thread (`worker-entry.ts`): onnxruntime-node's `run()` is synchronous,
  and in the server thread a batch stalled every request for up to 572 ms. On the worker: 4 ms.
- `src/nlp/thai-entities.ts`, `src/workers/thai-ner.ts`: the NER cache and sweep.
- `src/nlp/thai-chunks.ts`: sentence ends per long line, cached by the line's hash.
- `src/search/thai-query-keys.ts`: Thai query words as entity keys.
- `src/extensions/thai-nlp/extension.ts`: all of the above joins the server as one extension. It starts the
  NER sweep, adds `entities.thaiNer` / `entities.thaiNlp` to `/api/health`, and answers two hooks the search
  core asks: `document.entities` (names from the cache, for entity links and pointers) and
  `query.entityKeys` (the Thai word n-grams). `ORACLE_DISABLE_EXTENSION=thai-nlp` switches all of it off;
  Thai FTS word cuts stay, they are how Thai text is stored.

## What it is not

- **Not an embedding model.** The package has no embedding head. Its per-word states are trained
  for tagging, not similarity. Vectors still come from the configured embedder.
- **Not a better FTS tokenizer.** arra segments documents and queries the same way and searches a Thai
  run as a phrase, so `Intl.Segmenter` cuts that look wrong (`บท|เรียน`) still match. Coarser cuts can
  lose recall (`เรียน` no longer finds `บทเรียน`), and the model is about 230 times slower.
- **Not tuned for tech notes.** The NER head was trained on Thai news. On a mixed Thai/English vault it
  read `README` as a place and `serial.log` as an organisation, so only entities with Thai letters
  are linked; arra's own extractor already links Latin names.

## Search for a Thai question

Thai has no spaces, so a question, or its Thai part, is often one run, and a run is searched as one phrase: it finds only a
note with that exact text. So a second keyword search asks for the **words** of every Thai run in the question, also when it
holds English words, a number or several runs (`src/search/thai-words.ts`). For `ร้าน coffee หยุดวันจันทร์`:

```
("หยุด" OR "วัน" OR "จันทร์") NOT ("ร้าน" OR "coffee" OR "หยุด วัน จันทร์")
```

The part after NOT is what the first search asked for: its matches are in the first list or counted there already.

- **The rule:** the answer of the search as it was is finished first (fusion, tiers, folding, sorting, entity links,
  reranker), and the notes that hold only words are put after its last note. They never move, replace or rescore a note of
  that first list, and their scores are below its lowest score. When the first list is empty they are the answer.
- Among themselves they come best bm25 first, equal ranks by id. `sort=newest` and `sort=tier` apply inside the part. There
  is no tier, entity or reranker boost in it.
- They respect every filter (type, project, org, tag, said_by, room, said_after, said_before, tier, as-of, space) and carry the
  same who-said fields. Hidden tiers stay out, and take no place among the best 100. A superseded note is shown as its
  successor when that one passes the filters too; with a who-said or as-of filter it is shown as itself, as in the first list.
- It works the same in the default, a named and a private space, the MCP tool and all spaces. Hub search fills each source's
  list up to its limit. `mode=vector` answered by meaning gets no words: that caller asked for no keyword search. Ask,
  vector compare and the search chain do not use the words.
- **Paging:** the words start where the first list ends, and `total` is the first list's total plus the words-only notes
  (the best 100 at most), the same on every page. `GET /api/search` sorts and boosts a page inside a pool of 4 x limit +
  offset rows, so its later pages could repeat or skip a note. When there are words to append, page 1 is still that page, and
  later pages go on with the rest of the widest pool (200 rows), so a walk with one limit gives every note once.
- That costs one more run of the first list (one more meaning search) per page, and up to two on a later page. A keyword
  answer that fits its pool needs none.
- More matches than the widest pool are counted in `total` but not reached by paging, as before. While meaning search fills
  the pool, the words come only after those hits, so they show mostly in keyword mode, in small spaces, and when meaning
  finds little.
- All spaces: when the first search matches more than 200 notes, no words are appended.
- A question with no Thai run of several words (English, a number, single Thai words) is searched exactly as before.
- **Mixed questions:** the first search also finds every note with the English word, and those stay on top. So a common English
  word can put many notes before the ones the Thai words find, and past page 1. A note that holds the English word is never
  appended, even when its Thai words fit better.
- At most the eight longest words are asked. One-character segments are left out, and so is a word in more than 50,000
  documents (`common-terms.ts`). That count is over all spaces, so someone in a named space who holds a note with the word
  can learn that it is in more than 50,000 documents in all; no text, id or space name is shown. This is accepted.
- On 43 made-up notes and 18 questions (`tests/http/search/thai-words/recall.test.ts`, keyword mode), the right note was found
  for 0 of 18 before; now it is first for 17 (18 in a hub's list) and in the top 3 for 18. Real vaults will do worse.
- On 20 made-up notes and 8 questions with an English word (`mixed-recall.test.ts`, keyword mode), the right note was in the top 5
  for 2 of 8 before and is now for 8; it was first for 1 and is now for 3, because notes with the English word come first.
- Cost: one more keyword query, and one capped count per word not seen in the last 10 minutes.
- A Thai question about a note written in English is still not found by keyword.

## Upgrading: rebuild entity keys once

`entityKey` used to drop Thai vowel and tone marks (`ดาวจรปัจจุบัน` was stored as `ดาวจรปจจบน`). It now
keeps them, so pointer rows and entity links written before this change no longer match Thai queries.
Rebuild them once after upgrading: `bun run pointers:backfill` (whole corpus, one pass). Entity links
are rewritten as each document is re-indexed or swept by the NER worker.
