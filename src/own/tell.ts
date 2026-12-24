/**
 * `remember ...`: one small file in `~/arra/told/`, with the day and its first words as its name and nothing in it but what was said. It is read like every other
 * file, so there is one road for all notes, and whoever opens the folder can read, change or move what was told.
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { slugifyTitle } from '@/util/slug.ts';
import { today } from './put-aside.ts';

export const TOLD = 'told';
const plain = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

export function tell(text: string): { file: string; again: boolean } {
  const dir = path.join(REPO_ROOT, TOLD), name = slugifyTitle(text, 50) || 'note';
  fs.mkdirSync(dir, { recursive: true });
  for (const file of fs.readdirSync(dir).filter((one) => one.normalize('NFC').includes(name.normalize('NFC'))).map((one) => path.join(dir, one))) if (plain(fs.readFileSync(file, 'utf8')) === plain(text)) return { file, again: true };
  for (let n = 1; ; n++) {
    const file = path.join(dir, `${today()}_${name}${n > 1 ? `-${n}` : ''}.md`);
    try { fs.writeFileSync(file, `${text.trim()}\n`, { flag: 'wx' }); return { file, again: false }; } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || n > 99) throw error; }
  }
}
