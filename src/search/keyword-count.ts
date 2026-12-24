/**
 * How many parts of notes the keywords of one search match (#3466), for the `matched` of GET /api/search. The `total` of a
 * search answer cannot say it: a hybrid search counts the neighbours of meaning search there too.
 * A symbol key goes along when an answer is spread and never into JSON, so no route or tool gets a new field from it.
 */
export const KEYWORD_COUNT = Symbol('keywordCount');

/** `capped`: counting stopped there (fts-count.ts), so `total` is "at least". */
export interface KeywordCount {
  total: number;
  capped: boolean;
  /** The same count with one more clause over `d` (oracle_documents): `space=` and asOf narrow an answer too. */
  within: (sql: string, params: unknown[], join?: string) => { total: number; capped: boolean };
}
export interface Counted {
  [KEYWORD_COUNT]?: KeywordCount;
}
