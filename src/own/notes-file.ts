/**
 * The file that `arra pack` makes: an ordinary `tar.gz`, so everybody can open it without arra (`tar -xzf <file>`), each note with its own name and
 * day. What is in it stands in its last part, `arra-notes.json`. One note at a time is held in memory, on both sides.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createGunzip, createGzip } from 'node:zlib';

export interface PackedNote { path: string; bytes: number; sha256: string; /** When it was last written, in ms. */ at: number }
export interface Manifest {
  format: 'arra-notes 1';
  machine: string;
  /** A sign for that folder on that machine: two machines may have one name. */
  from: string;
  madeAt: string;
  folder: string;
  notes: PackedNote[];
  /** What stayed there, but for what is private: that is nobody's business elsewhere. */
  leftOut: string[];
}
export const LIST = 'arra-notes.json';
export const sha = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

const BLOCK = 512;
/** No part of such a file is longer: a note is 2 MB at most, and the list of a million notes is shorter. */
const LONGEST = 256 * 1024 * 1024;
const octal = (n: number, width: number) => `${Math.max(0, Math.floor(n)).toString(8).padStart(width - 1, '0')}\0`;
/** The sum over a header, its own place counted as blanks. */
const sumOf = (block: Uint8Array) => block.reduce((sum, byte, i) => sum + (i >= 148 && i < 156 ? 32 : byte), 0);

function header(name: string, size: number, at: number, type: '0' | 'x'): Buffer {
  const block = Buffer.alloc(BLOCK);
  const fields: Array<[from: number, text: string]> = [
    [0, name], [100, octal(0o600, 8)], [108, octal(0, 8)], [116, octal(0, 8)], [124, octal(size, 12)], [136, octal(at / 1000, 12)],
    [156, type], [257, 'ustar\0'], [263, '00'],
  ];
  for (const [from, text] of fields) block.write(text, from);
  block.write(`${sumOf(block).toString(8).padStart(6, '0')}\0 `, 148);
  return block;
}
const filled = (bytes: Uint8Array) => Buffer.concat([bytes, Buffer.alloc((BLOCK - (bytes.length % BLOCK)) % BLOCK)]);
/** `<length> path=<name>\n`, where the length counts its own digits too: for a name that is long or not plain letters. */
function nameAlone(name: string): Buffer {
  const rest = Buffer.byteLength(` path=${name}\n`);
  let length = rest + 1;
  while (String(length).length + rest !== length) length = String(length).length + rest;
  return Buffer.from(`${length} path=${name}\n`);
}
/** The name in such a part, also one with a line end in it. */
function nameFrom(part: Buffer): string | undefined {
  for (let i = 0; i < part.length;) {
    const length = Number.parseInt(part.toString('latin1', i, i + 20), 10), line = part.toString('utf8', i, i + length - 1);
    if (!(length > 0)) return undefined;
    const said = /^\d+ path=([\s\S]*)$/.exec(line);
    if (said) return said[1];
    i += length;
  }
  return undefined;
}

export interface NotesFile { add(name: string, bytes: Uint8Array, at: number): Promise<void>; end(): Promise<void>; stop(): void }
/** Writes into a file that is there already. Every call throws what went wrong with the disk, also when it was an earlier one. */
export function writeNotesFile(place: string): NotesFile {
  const out = fs.createWriteStream(place), zip = createGzip();
  let failed: Error | undefined, wake = () => {};
  const fail = (error: Error) => { failed ??= error; wake(); };
  out.on('error', fail);
  zip.on('error', fail);
  zip.pipe(out);
  const write = async (bytes: Buffer) => {
    if (!failed && !zip.write(bytes)) await new Promise<void>((go) => { wake = go; zip.once('drain', go); });
    if (failed) throw failed;
  };
  return {
    async add(name, bytes, at) {
      const plain = name.length <= 100 && /^[\x20-\x7e]*$/.test(name), alone = nameAlone(name);
      if (!plain) await write(Buffer.concat([header('name', alone.length, at, 'x'), filled(alone)]));
      await write(Buffer.concat([header(plain ? name : 'note', bytes.length, at, '0'), filled(bytes)]));
    },
    async end() {
      await write(Buffer.alloc(2 * BLOCK));
      await new Promise<void>((go) => { wake = go; out.once('close', go); zip.end(); });
      if (failed) throw failed;
    },
    stop() { zip.destroy(); out.destroy(); },
  };
}

/** The file ends too early, or somebody changed it, or it is no such file. */
export class NotWhole extends Error {}
const text = (block: Buffer, from: number, length: number) => block.toString('utf8', from, from + length).replace(/\0[\s\S]*$/, '');
const isZipError = (error: unknown) =>
  /^Z_/.test((error as NodeJS.ErrnoException).code ?? '') || /unexpected end|incorrect header|invalid/i.test(String(error));

/** Every file in it, in order. Throws `NotWhole`. */
export async function* readNotesFile(place: string): AsyncGenerator<{ name: string; bytes: Buffer }> {
  const source = fs.createReadStream(place), stream = source.pipe(createGunzip());
  source.on('error', (error) => stream.destroy(error));
  const parts = stream[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  let held: Buffer = Buffer.alloc(0), name: string | undefined;
  const take = async (n: number): Promise<Buffer> => {
    const more = [held];
    for (let have = held.length; have < n;) {
      const { value, done } = await parts.next();
      if (done) throw new NotWhole();
      more.push(value);
      have += value.length;
    }
    const all: Buffer = more.length > 1 ? Buffer.concat(more) : held;
    held = all.subarray(n);
    return all.subarray(0, n);
  };
  try {
    for (;;) {
      const block = await take(BLOCK), size = Number.parseInt(text(block, 124, 12), 8), type = text(block, 156, 1) || '0';
      if (block.every((byte) => byte === 0)) { while (!(await parts.next()).done); return; } // to its very end, where the sum over all of it stands
      if (!(size >= 0 && size <= LONGEST) || Number.parseInt(text(block, 148, 8), 8) !== sumOf(block)) throw new NotWhole();
      const bytes = (await take(Math.ceil(size / BLOCK) * BLOCK)).subarray(0, size);
      if (type === 'x') { name = nameFrom(bytes); continue; }
      if (type === '0') yield { name: name ?? text(block, 0, 100), bytes };
      name = undefined;
    }
  } catch (error) {
    throw isZipError(error) ? new NotWhole() : error;
  } finally {
    stream.destroy();
    source.destroy();
  }
}
