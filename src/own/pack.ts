/**
 * `arra pack <folder>`: the notes of a folder in one file, for another machine (notes-file.ts). The folder is looked at as for a reading, so what is
 * not read does not travel either; what is private and what seems to hold a key stays too (stays.ts). It makes one new file, changes nothing else,
 * and needs no arra on this machine.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PACKED } from './hear.ts';
import type { LeftOut } from './left-out.ts';
import { LIST, sha, writeNotesFile, type Manifest, type PackedNote } from './notes-file.ts';
import { wordsIn } from './read-note.ts';
import { whyItStays } from './stays.ts';
import { walkNotes } from './walk.ts';

/** The day by the clock on the wall, as 2026-12-25. */
const today = () => new Date().toLocaleDateString('sv-SE');
const machineName = () => os.hostname().split('.')[0]!.toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'elsewhere';

/** What a machine calls itself, whatever name a person gives it. */
function machineSign(): string {
  try {
    if (process.platform !== 'darwin') return fs.readFileSync('/etc/machine-id', 'utf8').trim();
    const said = Bun.spawnSync(['/usr/sbin/ioreg', '-rd1', '-c', 'IOPlatformExpertDevice']).stdout.toString();
    return /"IOPlatformUUID" = "([^"]+)"/.exec(said)?.[1] ?? os.hostname();
  } catch { return os.hostname(); }
}
/** The same for each pack of this folder, another one for every other folder and machine. It tells neither. */
const signOf = (folder: string) => sha(`${machineSign()}\n${fs.realpathSync(folder)}`).slice(0, 16);

const NAME = 'notes-from-', HALF = `${PACKED}.part`, STOPPED = 60_000;
/** What is left of packs that were killed: halves that nobody wrote to for a minute. */
function dropHalves(into: string): void {
  for (const name of fs.readdirSync(into).filter((one) => one.startsWith(NAME) && one.endsWith(HALF))) {
    const half = path.join(into, name), at = fs.statSync(half, { throwIfNoEntry: false })?.mtimeMs ?? Infinity;
    if (Date.now() - at > STOPPED) fs.rmSync(half, { force: true });
  }
}
/** A name nobody has. The half file beside it holds the name until the pack is whole. */
function freePlace(into: string, name: string): string {
  for (let n = 1; ; n++) {
    const place = path.join(into, `${name}${n > 1 ? `-${n}` : ''}${PACKED}`), half = `${place}.part`;
    if (fs.existsSync(place)) continue;
    try { fs.closeSync(fs.openSync(half, 'wx', 0o600)); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
      throw error;
    }
    if (!fs.existsSync(place)) return place;
    fs.rmSync(half);
  }
}

/** `came`: in the folder of an own arra, what other machines sent. */
const cameFrom = (folder: string): string[] =>
  (fs.existsSync(path.join(folder, '.arra', 'arra.json')) ? fs.readdirSync(folder).filter((name) => name.startsWith('from-')) : []);

export interface Pack { /** Without one when there was nothing to pack. */ file?: string; notes: number; bytes: number; left: LeftOut }
export async function pack(folder: string, into: string): Promise<Pack> {
  const { notes: files, left } = walkNotes(folder, { leave: new Map(cameFrom(folder).map((name) => [path.join(folder, name), 'came'])) });
  dropHalves(into);
  const place = freePlace(into, `${NAME}${machineName()}-${today()}`), half = `${place}.part`, out = writeNotesFile(half), notes: PackedNote[] = [];
  const drop = () => { out.stop(); fs.rmSync(half, { force: true }); };
  const stopped = () => { drop(); process.exit(130); };
  process.once('SIGINT', stopped);
  try {
    for (const file of [...files.keys()].sort()) {
      let bytes: Buffer, at: number;
      try { at = Math.floor(fs.statSync(file).mtimeMs); bytes = fs.readFileSync(file); } catch { left.add('shut', file); continue; }
      const words = wordsIn(bytes), why = 'why' in words ? words.why : whyItStays(file, words.text);
      if (why) { left.add(why, file); continue; }
      const name = path.relative(folder, file).split(path.sep).join('/');
      await out.add(name, bytes, at); // as it lies there, byte for byte
      notes.push({ path: name, bytes: bytes.length, sha256: sha(bytes), at });
    }
    if (!notes.length) { drop(); return { notes: 0, bytes: 0, left }; }
    const madeAt = new Date(), list: Manifest = {
      format: 'arra-notes 1', machine: machineName(), from: signOf(folder), madeAt: madeAt.toISOString(), folder: path.basename(folder), notes,
      leftOut: left.counts(['private', 'closed']).map(({ said }) => said),
    };
    await out.add(LIST, Buffer.from(JSON.stringify(list)), madeAt.getTime());
    await out.end();
    fs.renameSync(half, place);
    return { file: place, notes: notes.length, bytes: fs.statSync(place).size, left };
  } catch (error) { drop(); throw error; } finally { process.off('SIGINT', stopped); }
}
