/** Ctrl-C while it works stops the work, and nothing else: the prompt is still there, the notes are untouched, the same question is answered the next time. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), here = ownArra('prompt-stop', { embedder: embedder.url });
afterAll(() => { embedder.held = false; embedder.stop(); });

test('the work ends, the prompt stays', async () => {
  const note = here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  await here.arra(['notes']);
  const { code, shown } = await here.atTerminal([], [
    ['> ', async () => { embedder.held = true; return 'where is the spare key\r'; }],
    ['where is the spare key', async () => { while (!embedder.waiting) await Bun.sleep(5); return '\x03'; }], // it is at work now
    ['Stopped. Your notes are untouched.', async () => { embedder.held = false; return ''; }],
    ['> ', 'where is the spare key\r'], ['Auntie Muai', ''], ['> ', '\r'],
  ]);
  expect(shown).toContain('\nThe spare key is with Auntie Muai.');
  expect(code).toBe(0);
  expect(fs.readFileSync(note, 'utf8')).toBe('The spare key is with Auntie Muai.\n');
  expect(fs.readdirSync(path.join(here.home, 'notes'))).toEqual(['2026-03-05.md']);
}, 30_000);
