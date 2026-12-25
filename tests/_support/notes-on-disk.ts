/** For tests of what an own arra reads, packs and takes: a folder to its last bit, what the index holds, and a pack as another machine makes it. */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { FTS_BY_ID } from '@/search/fts-lookup.ts';
import { LIST, sha, writeNotesFile, type Manifest } from '@/own/notes-file.ts';

/** Every place below a folder, but for what lies in one that may not be opened. */
function below(folder: string): string[] {
  let names: fs.Dirent[];
  try { names = fs.readdirSync(folder, { withFileTypes: true }); } catch { return []; }
  return names.flatMap((one) => [path.join(folder, one.name), ...(one.isDirectory() ? below(path.join(folder, one.name)) : [])]).sort();
}

/** Every name below a folder, its rights, its size, its times and its bytes. Two such lists that are equal say that nobody touched it. */
export const stateOf = (folder: string): string[] => [folder, ...below(folder)].map((place) => {
  const { mode, size, mtimeNs, ctimeNs } = fs.lstatSync(place, { bigint: true }), kind = fs.lstatSync(place);
  const what = kind.isSymbolicLink() ? fs.readlinkSync(place) : kind.isFile() && mode & 0o400n ? sha(fs.readFileSync(place)) : '';
  return [path.relative(folder, place), mode, size, mtimeNs, ctimeNs, what].join(' ');
});

/** The index of an own arra. Not read-only: the SQLite of a Mac cannot open it like that while no other process has it open. */
export const indexOf = (root: string) => new Database(path.join(root, '.arra', 'oracle.db'), { readwrite: true });
/** What it knows: the words of each note, by its name. */
export function known(root: string): Record<string, string> {
  const index = indexOf(root), out: Record<string, string> = {};
  try {
    const rows = index.query(`SELECT d.source_file AS name, f.content AS words FROM oracle_documents d JOIN ${FTS_BY_ID} f ON f.id = d.id ORDER BY d.id`).all();
    for (const { name, words } of rows as Array<{ name: string; words: string }>) out[name] = name in out ? `${out[name]}\n${words}` : words;
    return out;
  } finally { index.close(); }
}

/** The texts whose meaning is known, as a search sees them. */
export async function meant(root: string): Promise<string[]> {
  const store = await (await import('@lancedb/lancedb')).connect(path.join(root, '.arra', 'lancedb')), out: string[] = [];
  for (const name of await store.tableNames()) {
    const rows = await (await store.openTable(name)).query().select(['text']).toArray() as Array<{ text: string }>;
    out.push(...rows.map((row) => row.text));
  }
  return out.sort();
}

/** The lines that stand indented below a line of what was said. */
export function linesBelow(said: string, head: string): string[] {
  const lines = said.split('\n'), start = lines.indexOf(head) + 1, end = lines.findIndex((line, i) => i >= start && !line.startsWith('   '));
  return start ? lines.slice(start, end < 0 ? undefined : end).map((line) => line.trim()) : [];
}

/** Which of these words stand in a file, or anywhere below a folder: in a name, or in the bytes of a file, opened first when it is zipped. */
export const wordsIn = (place: string, words: string[]): string[] => words.filter((word) => [place, ...below(place)].some((one) => {
  if (path.relative(place, one).includes(word)) return true;
  if (!fs.statSync(one, { throwIfNoEntry: false })?.isFile()) return false;
  const bytes = fs.readFileSync(one);
  return (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).includes(word);
}));

export interface Sent {
  notes: Record<string, string>;
  /** When the notes were written over there, in ms. */
  at?: number;
  /** What the list says, when it is not as it would be. */
  list?: Partial<Manifest>;
  /** Of these notes the words were changed on the way. */
  spoiled?: string[];
}
/** A pack from a made-up machine named `m5`. Returns its place. */
export async function packFrom(place: string, { notes, at = Date.UTC(2024, 4, 6), list, spoiled = [] }: Sent): Promise<string> {
  const file = writeNotesFile(place), all = Object.entries(notes).map(([name, text]) => ({ name, bytes: Buffer.from(text) }));
  for (const { name, bytes } of all) await file.add(name, spoiled.includes(name) ? Buffer.concat([bytes, bytes]) : bytes, at);
  const said: Manifest = {
    format: 'arra-notes 1', machine: 'm5', from: 'aaaaaaaaaaaaaaaa', madeAt: '2026-12-20T10:00:00.000Z', folder: 'notes',
    notes: all.map(({ name, bytes }) => ({ path: name, bytes: bytes.length, sha256: sha(bytes), at })), leftOut: [], ...list,
  };
  await file.add(LIST, Buffer.from(JSON.stringify(said)), at);
  await file.end();
  return place;
}
