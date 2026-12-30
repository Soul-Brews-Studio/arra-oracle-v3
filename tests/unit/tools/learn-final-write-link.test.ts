// oracle_learn (vault mode): a link that leads nowhere, sitting at the name the note would get, counts as a taken name.
// The note goes to the next free name and nothing is created where the link points.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dateSlug } from '@/learn/markdown.ts';
import { learn, outer, vault } from './_learn-vault-kit.ts';

test('a dangling link at the note\'s name is not written through: the note takes the next name', async () => {
  const dir = path.join(vault, 'github.com', 'l', 'fin', 'ψ', 'memory', 'learnings');
  fs.mkdirSync(dir, { recursive: true });
  const planted = path.join(outer, 'planted.md');
  const taken = path.join(dir, `${dateSlug(new Date())}_final-link.md`);
  fs.symlinkSync(planted, taken);
  const { isError, out } = await learn({ project: 'l/fin', pattern: 'final link' });
  expect(isError, JSON.stringify(out)).toBe(false);
  expect(fs.existsSync(planted)).toBe(false);
  expect(fs.lstatSync(taken).isSymbolicLink()).toBe(true);
  expect(path.basename(out.file!)).toBe(`${dateSlug(new Date())}_final-link-2.md`);
  expect(out.id).toBe(`learning_${dateSlug(new Date())}_final-link-2`);
  expect(fs.readFileSync(out.file!, 'utf-8')).toContain(`id: ${out.id}`);
});
