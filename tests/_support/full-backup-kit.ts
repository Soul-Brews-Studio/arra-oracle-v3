// The backup of a whole made-up server, as step 1 of docs/private-spaces.md has it: both databases, the notes, a README.md, and SHA256SUMS of every file.
import fs from 'node:fs';
import path from 'node:path';
import { vacuumInto } from '@/cli/data/copy-db.ts';

const filesIn = (dir: string) => (fs.readdirSync(dir, { recursive: true }) as string[]).filter((name) => fs.lstatSync(path.join(dir, name)).isFile()).sort();
const sumOf = (file: string) => new Bun.CryptoHasher('sha256').update(fs.readFileSync(file)).digest('hex');

/** SHA256SUMS anew, for what lies in the folder now. */
export function sums(dir: string): string {
  fs.writeFileSync(path.join(dir, 'SHA256SUMS'), filesIn(dir).filter((name) => name !== 'SHA256SUMS').map((name) => `${sumOf(path.join(dir, name))}  ${name}\n`).join(''));
  return dir;
}

/** `data`: a data dir with its own ψ. */
export function fullBackup(data: string, dir: string): string {
  fs.cpSync(path.join(data, 'ψ'), path.join(dir, 'ψ'), { recursive: true });
  for (const name of ['oracle.db', 'vectors.db']) if (fs.existsSync(path.join(data, name))) vacuumInto(path.join(data, name), path.join(dir, name));
  fs.writeFileSync(path.join(dir, 'README.md'), 'made up\n');
  return sums(dir);
}
