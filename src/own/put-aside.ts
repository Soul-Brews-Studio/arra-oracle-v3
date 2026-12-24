/** Nothing is thrown away: the words of a note that leaves the index, because its file is gone, are kept as a file in `.arra/put-aside/<day>/`. */
import fs from 'node:fs';
import path from 'node:path';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { withoutExpansions } from '@/search/acronyms.ts';
import { FTS_CONTENT_BY_ID } from '@/search/fts-lookup.ts';

const pad = (n: number) => String(n).padStart(2, '0');
/** The day by the clock on the wall. */
export const today = (at = new Date()) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
export const asideDir = () => path.join(ORACLE_DATA_DIR, 'put-aside', today());

/** Writes the words of these rows, one file for each file they were read from, and says where the first one lies. */
export function putAside(ids: string[]): string | undefined {
  const texts = new Map<string, string[]>();
  for (const id of ids) {
    const row = sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as { f: string } | null;
    const words = withoutExpansions((sqlite.prepare(FTS_CONTENT_BY_ID).get(id) as { content: string } | null)?.content ?? '').trim();
    if (row && words) texts.set(row.f, [...texts.get(row.f) ?? [], words]);
  }
  let first: string | undefined;
  for (const [name, parts] of texts) {
    const at = path.join(asideDir(), name.replace(/^mine\//, ''));
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, `${parts.join('\n\n')}\n`);
    first ??= at;
  }
  return first;
}
