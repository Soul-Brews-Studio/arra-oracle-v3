# Pages of a search

`GET /api/search` and the `oracle_search` tool make **one ordered list** per search, and every page is a slice of it
(`src/search/one-list.ts`, `src/routes/search/answer.ts`). Walking the pages with one `limit` gives every note of the list
once, and `total` is the same on every page.

## The order

| `sort` | the list |
|---|---|
| `relevance` | Page 1 is ranked inside the best 4 x `limit` rows. The rest of the widest pool follows. So the list depends on `limit`: walk with one `limit`. |
| `newest` | The whole answer, newest first. Page 1 holds the newest notes of the answer, also when they match weakly. |
| `tier` | The whole answer in the order of the tiers, best score first inside a tier. |

Notes found only by the words of a Thai question come last (`docs/thai-nlp.md`).

## What "the whole answer" is

It is the widest pool, not every match in the database:

- **`GET /api/search`, one space:** the best 200 rows of the fused keyword and meaning search, less the ones a hidden tier,
  a folded superseded note or a filter takes away. In a named space the keyword and the meaning search give up to 200 each.
- **`oracle_search`:** the best 100 of each search (`ORACLE_RETRIEVE_DEPTH`), or `limit` when that is more.
- **All spaces:** the pages go on past 200, up to offset 10,000. `newest` and `tier` sort the best 200 matches, then the
  next 200, and so on. They do not sort all matches at once.

So with more matches than that, `sort=newest` is the newest of the best matches, and a newer note that matches worse than the
200th is on no page. `GET /api/search` still counts it: `total` can be larger than what the pages hold (it is an estimate then,
because hidden notes past the pool are not looked at). `oracle_search` counts only what its pages hold.

## Cost

`GET /api/search` reads the keyword index twice when its answer is larger than page 1's pool, and once otherwise. The vector
store is asked one time per search, for the widest pool (`src/search/nearest.ts`).
