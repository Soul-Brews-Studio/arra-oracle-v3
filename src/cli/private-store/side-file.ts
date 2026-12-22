/**
 * The side file of `move-old-rows` (#3436): the rows taken out of the shared store, with their text. A new file, mode 600,
 * one JSON line each, and a last line with the count and the sha256 of all before it. A file without that line is not whole.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Refused } from './context.ts';
import type { RowData } from './shared-rows.ts';

export interface SideRow extends RowData { adapter: string; collection: string; hadNote: boolean }

const FORMAT = 'arra-private-rows-1';

export function writeSideFile(file: string, space: string, rows: SideRow[]): void {
  const partial = `${file}.partial`;
  if (fs.existsSync(file) || fs.existsSync(partial)) throw new Refused('the side file (or its .partial) is there already: name a new one');
  const body = [{ format: FORMAT, space }, ...rows].map((line) => `${JSON.stringify(line)}\n`).join('');
  const fd = fs.openSync(partial, 'wx', 0o600);
  try {
    fs.fchmodSync(fd, 0o600);
    fs.writeFileSync(fd, `${body}${JSON.stringify({ end: rows.length, sha256: sha(body) })}\n`);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  // link() does not replace a file that appeared meanwhile, rename() would.
  fs.linkSync(partial, file);
  fs.unlinkSync(partial);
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
  const key = ({ id, document, metadata, vector }: RowData) => JSON.stringify([id, document, Object.entries(metadata).sort(([x], [y]) => x.localeCompare(y)), vector]);
  const left = a.map(key).sort(), right = b.map(key).sort();
  return left.length === right.length && left.every((row, i) => row === right[i]);
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
