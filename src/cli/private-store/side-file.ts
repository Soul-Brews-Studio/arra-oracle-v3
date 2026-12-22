/**
 * The side file of `move-old-rows` (#3436): the rows taken out of the shared store, with their text. A new file, mode 600,
 * one JSON line each, and a last line with the count and the sha256 of all before it. A file without that line is not whole.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { rowKey } from '@/vector/adapters/unchanged.ts';
import { Refused } from './context.ts';
import type { RowData } from './shared-rows.ts';

/** A row, the collection it came from (engine, name, real path, model), and whether it had a note then. */
export interface SideRow extends RowData { adapter: 'sqlite-vec' | 'lancedb'; collection: string; path: string; model: string; hadNote: boolean }

const FORMAT = 'arra-private-rows-2';

export function writeSideFile(file: string, space: string, rows: SideRow[]): void {
  const partial = `${file}.partial`;
  if (fs.existsSync(file)) throw new Refused('the side file is there already: name a new one');
  if (fs.existsSync(partial)) throw new Refused('a .partial of this side file is there: it holds notes\' text and nothing was removed for it, so delete it, or name a new file');
  const body = [{ format: FORMAT, space }, ...rows].map((line) => `${JSON.stringify(line)}\n`).join('');
  try {
    const fd = fs.openSync(partial, 'wx', 0o600);
    try {
      fs.fchmodSync(fd, 0o600);
      fs.writeFileSync(fd, `${body}${JSON.stringify({ end: rows.length, sha256: sha(body) })}\n`);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    // link() does not replace a file that appeared meanwhile, rename() would.
    fs.linkSync(partial, file);
  } finally { fs.rmSync(partial, { force: true }); } // it holds the text: never left behind by an error
  const dir = fs.openSync(path.dirname(path.resolve(file)), 'r');
  try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
}

export function readSideFile(file: string, space: string): SideRow[] {
  let text: string;
  try { text = fs.readFileSync(file, 'utf8'); } catch { throw new Refused('the side file cannot be read'); }
  const bad = new Refused('the side file is not whole, or is not one of these');
  const cut = text.lastIndexOf('\n', text.length - 2) + 1;
  const body = text.slice(0, cut);
  let head: { format?: unknown; space?: unknown }, rows: SideRow[], end: { end?: unknown; sha256?: unknown };
  try {
    [head, ...rows] = body.split('\n').filter(Boolean).map((line) => JSON.parse(line)) as [typeof head, ...SideRow[]];
    end = JSON.parse(text.slice(cut));
  } catch { throw bad; }
  if (head?.format !== FORMAT || end.end !== rows.length || end.sha256 !== sha(body)) throw bad;
  if (head.space !== space) throw new Refused('the side file is of another space');
  return rows;
}

/** The same rows, field for field, in any order. */
export function sameRows(a: RowData[], b: RowData[]): boolean {
  const left = a.map(rowKey).sort(), right = b.map(rowKey).sort();
  return left.length === right.length && left.every((row, i) => row === right[i]);
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
