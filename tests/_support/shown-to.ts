// Is a note shown to a caller? Asked of every reader of files, of a read by id, of search and of the list, on the move-notes box.
import { toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { readIn, runWithTenant } from '@tests/_support/move-notes-kit.ts';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { handleList } from '@/tools/list.ts';
import { handleSearch } from '@/tools/search.ts';

/** The ways that show `who` the word, or a row with one of the ids. */
export async function shownTo(who: string | undefined, file: string, ids: string[], word: string): Promise<string[]> {
  const out: string[] = [], has = (what: string, text: string) => { if (text.includes(word) || (what !== 'search' && ids.some((id) => text.includes(id)))) out.push(what); };
  for (const [name, read] of Object.entries(READERS)) has(name, await read(who, file));
  for (const id of ids) has('read by id', (await readIn(who, id)));
  const hits = toolJson(await runWithTenant(who, () => handleSearch(toolContext(), { query: word, mode: 'fts', limit: 20 } as never))).out.results as unknown[];
  if (hits.length) out.push('search');
  has('list', JSON.stringify(toolJson(await runWithTenant(who, () => handleList(toolContext(), { limit: 50 } as never))).out));
  return out;
}
