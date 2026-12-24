/** When a note is of, as a person would say it: the day in its name, else the one it says in its head, else the day its file was last written. */
import fs from 'node:fs';
import path from 'node:path';
import { sqlite } from '@/db/index.ts';
import { parseFrontmatterTime } from '@/indexer/frontmatter.ts';
import { today } from './put-aside.ts';

const IN_NAME = /(?:^|[^\d])((?:19|20)\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?!\d)/;

/** `at`: to tell which of two came later, also when both are of one day ("no, the meeting is at four"): then the later written file. */
export function dayOf(id: string, file: string | null): { day: string; at: number } {
  const named = file ? IN_NAME.exec(path.basename(file)) : null, day = named && `${named[1]}-${named[2]}-${named[3]}`;
  try {
    const { mtimeMs } = fs.statSync(file!), written = today(new Date(mtimeMs));
    if (day) return { day, at: day === written ? mtimeMs : Date.parse(`${day}T00:00`) };
    const at = parseFrontmatterTime(fs.readFileSync(file!, 'utf8').slice(0, 4000), ['date', 'created', 'created_at']) ?? mtimeMs;
    return { day: today(new Date(at)), at };
  } catch {
    const at = day ? Date.parse(`${day}T00:00`) : (sqlite.query('SELECT created_at AS at FROM oracle_documents WHERE id = ?').get(id) as { at: number } | null)?.at ?? Date.now();
    return { day: today(new Date(at)), at };
  }
}
