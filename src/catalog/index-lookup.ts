import { loadIndexes } from './available.ts';
import type { IndexEntry } from './index-parse.ts';

/** The index entry for `name` (first source to list it wins, like the Available tab), or undefined. */
export async function indexEntry(name: string): Promise<(IndexEntry & { index: string }) | undefined> {
  const { results } = await loadIndexes();
  for (const result of results) {
    const entry = result.entries.find((item) => item.name === name);
    if (entry) return { ...entry, index: result.name };
  }
  return undefined;
}
