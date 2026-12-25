/** Nothing is thrown away: the words of a note that leaves the index, because its file is gone, are kept as a file in `.arra/put-aside/<day>/`. */
import fs from 'node:fs';
import path from 'node:path';
import { ORACLE_DATA_DIR } from '@/config.ts';
import { sqlite } from '@/db/index.ts';
import { withoutExpansions } from '@/search/acronyms.ts';
import { FTS_CONTENT_BY_ID } from '@/search/fts-lookup.ts';
import { today } from './place-and-day.ts';

export { today };
export const asideDir = () => path.join(ORACLE_DATA_DIR, 'put-aside', today());

/** This name, or with a number when somebody has it: what was put aside earlier on the same day stays. */
export function freeName(at: string): string {
  const { dir, name, ext } = path.parse(at);
  let free = at;
  for (let n = 2; fs.existsSync(free); n++) free = path.join(dir, `${name}-${n}${ext}`);
  return free;
}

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
    const text = `${parts.join('\n\n')}\n`;
    let at = path.join(asideDir(), name.replace(/^mine\//, ''));
    fs.mkdirSync(path.dirname(at), { recursive: true });
    if (fs.existsSync(at) && fs.readFileSync(at, 'utf8') !== text) at = freeName(at);
    fs.writeFileSync(at, text);
    first ??= at;
  }
  return first;
}
