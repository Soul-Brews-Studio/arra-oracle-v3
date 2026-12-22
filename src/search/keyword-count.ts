/**
 * How many parts of notes the keywords of one search match (#3466), for the `matched` of GET /api/search. The `total` of a
 * search answer cannot say it: a hybrid search counts the neighbours of meaning search there too.
 * A symbol key goes along when an answer is spread and never into JSON, so no route or tool gets a new field from it.
 */
export const KEYWORD_COUNT = Symbol('keywordCount');

/** `capped`: counting stopped there (fts-count.ts), so `total` is "at least". */
export interface Counted {
  [KEYWORD_COUNT]?: { total: number; capped: boolean };
}
