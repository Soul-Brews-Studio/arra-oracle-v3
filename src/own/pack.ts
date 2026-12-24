/**
 * `arra pack <folder>`: one file with the notes of a folder, for another machine. It reads and writes one new file, nothing else, and asks no server. What must not
 * travel stays here and is counted: notes of a private space or that say they are private, notes that seem to hold a key, clones, links.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { headOf } from '@/indexer/note-head.ts';
import { closedToReader, whoseFile } from '@/indexer/whose-file.ts';
import { PACKED } from './hear.ts';
import { today } from './put-aside.ts';
import { walkNotes } from './walk.ts';

export const sha = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
export interface PackedNote { path: string; bytes: number; sha256: string; /** When the file was last written. */ at: number }
export interface Manifest { format: 'arra-notes 1'; machine: string; madeAt: string; folder: string; notes: PackedNote[]; leftOut: string[] }
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}|\bsk-[A-Za-z0-9_-]{20,}|(?:secret_access_key|api[_-]?key|access[_-]?token)\s*[:=]\s*\S{8,}/i;

/** Why something stays: said of one, said of more. Only of `named` ones the file that travels tells how many: that a machine has private notes is nobody's business over there. */
const STAYS = {
  key: { one: 'note seems to hold a key', more: 'notes seem to hold a key', named: true },
  clone: { one: 'git clone', more: 'git clones', named: true },
  private: { one: 'private note', more: 'private notes', named: false },
  closed: { one: 'folder of private notes', more: 'folders of private notes', named: false },
} as const;
type Why = keyof typeof STAYS;
const counted = (why: Why, n: number) => `${n} ${n === 1 ? STAYS[why].one : STAYS[why].more}`;

/** What a person writes at the top of a note that is for nobody else: `private: true`, `visibility: private`, `tags: [private]`. The index does not know these words; a note that says one of them does not travel. */
const SAYS_PRIVATE = /^\s*---[ \t]*\r?\n(?:(?!---)[^\n]*\n)*?(?:[ \t]*(?:private|confidential|secret)[ \t]*:(?![ \t]*(?:false|no|0)\b)|[^\n]*(?:\b(?:private|confidential)\b(?![ \t]*:)|ส่วนตัว))/i;

export interface Pack { file: string; machine: string; notes: number; bytes: number; left: string[] }
export async function pack(folder: string, into: string): Promise<Pack> {
  const machine = os.hostname().split('.')[0]!.toLowerCase().replace(/[^a-z0-9-]+/g, '-'), left = new Map<Why, string[]>(), files: Record<string, string> = {}, notes: PackedNote[] = [];
  const leave = (why: Why, name: string) => left.set(why, [...left.get(why) ?? [], name]);
  const own = fs.existsSync(path.join(folder, '.arra', 'arra.json')) ? fs.readdirSync(folder).filter((name) => name.startsWith('from-')).map((name) => path.join(folder, name)) : []; // an own arra: what came from other machines is not sent on
  const seen = walkNotes(folder, new Set(own));
  for (const dir of seen.closed) leave('closed', path.relative(folder, dir));
  for (const [file] of seen.notes) {
    const name = path.relative(folder, file).split(path.sep).join('/'), text = fs.readFileSync(file, 'utf8'), whole = fs.realpathSync(file).split(path.sep).join('/'); // where it really lies: the folder named may itself be inside a space's
    if (/\/ψ\/tenants\//.test(whole.normalize('NFC'))) { leave('private', name); continue; }
    if (SAYS_PRIVATE.test(text) || closedToReader(whoseFile(whole, headOf(text)), undefined)) { leave('private', name); continue; }
    if (SECRET.test(text)) { leave('key', name); continue; }
    files[name] = text; notes.push({ path: name, bytes: Buffer.byteLength(text), sha256: sha(text), at: Math.round(fs.statSync(file).mtimeMs) });
  }
  for (const dir of seen.clones) leave('clone', path.relative(folder, dir));
  const words = [...left].map(([why, names]) => (STAYS[why].named ? `${counted(why, names.length)} (${names.slice(0, 2).join(', ')}${names.length > 2 ? ', ...' : ''})` : counted(why, names.length)));
  if (!notes.length) return { file: '', machine, notes: 0, bytes: 0, left: words };
  const file = path.join(into, `notes-from-${machine}-${today()}${PACKED}`), manifest: Manifest = { format: 'arra-notes 1', machine, madeAt: new Date().toISOString(), folder: path.basename(folder), notes, leftOut: [...left].filter(([why]) => STAYS[why].named).map(([why, names]) => counted(why, names.length)) };
  if (fs.existsSync(file)) fs.renameSync(file, file.replace(PACKED, `-before-${Date.now()}${PACKED}`));
  await Bun.Archive.write(file, { 'arra-notes.json': JSON.stringify(manifest), ...files }, { compress: 'gzip' });
  fs.chmodSync(file, 0o600);
  return { file, machine, notes: notes.length, bytes: fs.statSync(file).size, left: words };
}
