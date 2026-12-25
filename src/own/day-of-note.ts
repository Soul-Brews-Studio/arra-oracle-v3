/**
 * When a note is of, as a person would say it: the day in the name of its file or of the folders it lies in, else the one
 * it says in its head, else the day the file was last written.
 */
import fs from 'node:fs';
import { sqlite } from '@/db/index.ts';
import { parseFrontmatterString, parseFrontmatterTime } from '@/indexer/frontmatter.ts';
import { today } from './put-aside.ts';

/** `2026-03-22.md`, `20260322 dentist.md`, `2026/03/22/dentist.md`, `2026-03/22/09.30_dentist.md`. The last one in the path counts. */
const DAY = /(?<!\d)((?:19|20)\d\d)[-_./]?(0[1-9]|1[0-2])[-_./]?(0[1-9]|[12]\d|3[01])(?!\d)/g;
const HEAD = ['date', 'created', 'created_at'];
/** A day without a clock is its midnight, by the clock on the wall. */
const midnight = (day: string) => Date.parse(`${day}T00:00`);

/** In milliseconds. The clock counts for the day of writing only: it tells which of two things told on one day came later ("no, the meeting is at four"). */
export function dayOf(id: string, file: string | null): number {
  const [, year, month, date] = [...(file ?? '').matchAll(DAY)].at(-1) ?? [], named = year && `${year}-${month}-${date}`;
  try {
    const written = fs.statSync(file!).mtimeMs, head = named ? '' : fs.readFileSync(file!, 'utf8').slice(0, 4000);
    const day = named || /^\d{4}-\d\d-\d\d$/.exec(parseFrontmatterString(head, HEAD) ?? '')?.[0];
    if (day) return day === today(new Date(written)) ? written : midnight(day);
    return parseFrontmatterTime(head, HEAD) ?? written;
  } catch { // the file is gone since
    if (named) return midnight(named);
    return (sqlite.query('SELECT created_at AS at FROM oracle_documents WHERE id = ?').get(id) as { at: number } | null)?.at ?? Date.now();
  }
}
