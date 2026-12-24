/**
 * `arra <file>` with what `arra pack` made: the notes are laid down in `~/arra/from-<machine>/`, in plain sight, and read like any folder. Nothing is written over:
 * a note that changed over there takes the place of the one that came before, which is put aside; one that was changed HERE stays, and the other lies beside it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ORACLE_DATA_DIR, REPO_ROOT } from '@/config.ts';
import { asideDir } from './put-aside.ts';
import { sha, type Manifest } from './pack.ts';

export interface Take { machine: string; folder: string; notes: number; fresh: number; same: number; changed: number; beside: string[]; leftOut: string[] }

export async function take(file: string): Promise<Take> {
  const all = await new Bun.Archive(await Bun.file(file).bytes()).files(), manifest = JSON.parse(await all.get('arra-notes.json')?.text() ?? '{}') as Manifest;
  if (manifest.format !== 'arra-notes 1') throw new Error('That is no file of arra notes. Nothing was changed.');
  const machine = manifest.machine.replace(/[^a-z0-9-]+/gi, '-') || 'elsewhere', folder = path.join(REPO_ROOT, `from-${machine}`, manifest.folder.replace(/[/\\]|^\.+/g, '-')), notes: Array<[string, Uint8Array, number]> = [];
  for (const { path: name, sha256, at } of manifest.notes) {
    if (path.isAbsolute(name) || name.split('/').some((part) => part === '..' || part.startsWith('.'))) throw new Error(`A name in that file leads out of its folder (${name}). Nothing was changed.`);
    const bytes = await all.get(name)?.bytes();
    if (!bytes || sha(bytes) !== sha256) throw new Error(`${name} did not arrive as it was packed: bring the file here once more. Nothing was changed.`);
    notes.push([name, bytes, at]);
  }
  const list = path.join(ORACLE_DATA_DIR, `from-${machine}.json`), was = fs.existsSync(list) ? JSON.parse(fs.readFileSync(list, 'utf8')) as Record<string, string> : {};
  const out: Take = { machine, folder, notes: notes.length, fresh: 0, same: 0, changed: 0, beside: [], leftOut: manifest.leftOut };
  for (const [name, bytes, at] of notes) {
    const key = `${manifest.folder}/${name}`;
    let to = path.join(folder, name);
    const here = fs.existsSync(to) ? sha(fs.readFileSync(to)) : null, theirs = sha(bytes);
    if (here === theirs) { out.same++; was[key] = theirs; continue; }
    if (here && here !== was[key]) { to = to.replace(/(\.[^.]+)$/, ` (from ${machine})$1`); out.beside.push(path.relative(folder, to)); if (fs.existsSync(to) && sha(fs.readFileSync(to)) === theirs) { out.same++; out.beside.pop(); continue; } } else if (here) out.changed++; else out.fresh++;
    if (fs.existsSync(to)) { const kept = path.join(asideDir(), path.relative(REPO_ROOT, to)); fs.mkdirSync(path.dirname(kept), { recursive: true }); fs.renameSync(to, kept); }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, bytes, { flag: 'wx' });
    fs.utimesSync(to, new Date(at), new Date(at)); // the day of a note is the day it was written, not the day it came
    was[key] = theirs;
  }
  fs.writeFileSync(list, JSON.stringify(was));
  return out;
}
