export const oneChunkPerFile = (): boolean => process.env.ORACLE_SEARCH_ALL_CHUNKS !== '1';

/**
 * Keep the best-ranked result per source file (#3103). Several chunks of one file used to take
 * 2-4 of the top 5 and push the second-best file out; the reporter measured recall@10
 * 0.387 -> 0.903 with this plus the other two #3103 fixes. Input must already be sorted
 * best-first. Results without a source file are always kept. ORACLE_SEARCH_ALL_CHUNKS=1 opts out.
 */
export function onePerSourceFile<T>(results: T[]): T[] {
  if (!oneChunkPerFile()) return results;
  const seen = new Set<string>();
  return results.filter((r) => {
    const file = (r as { source_file?: unknown }).source_file;
    if (typeof file !== 'string' || file === '') return true;
    if (seen.has(file)) return false;
    seen.add(file);
    return true;
  });
}
