/**
 * While it works. Ctrl-C stops the work and nothing else: the prompt is still there, the notes are untouched, the same question is answered the next time. A
 * line that is typed meanwhile is worked on after it.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), here = ownArra('prompt-stop', { embedder: embedder.url });
const note = here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
beforeAll(async () => { await here.arra(['notes']); });
afterAll(() => { embedder.held = false; embedder.stop(); });

test('the work ends, the prompt stays', async () => {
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

test('what is typed meanwhile comes next, below its own line', async () => {
  expect((await here.atTerminal([], [
    ['> ', async () => { embedder.held = true; return 'where is the spare key\r'; }],
    ['where is the spare key', async () => { while (!embedder.waiting) await Bun.sleep(5); return 'remember the well is dry\r'; }],
    ['remember the well is dry', async () => { embedder.held = false; return ''; }],
    ['Auntie Muai', ''], ['> remember the well is dry', ''], ['Kept.', ''], ['> ', '\r'],
  ])).code).toBe(0);
}, 30_000);

test('Ctrl-C on the page above it, while new notes are read, leads to the prompt', async () => {
  here.put('notes/2026-03-06.md', 'The barn is blue.\n');
  embedder.held = true;
  expect((await here.atTerminal([], [
    ['', async () => { while (!embedder.waiting) await Bun.sleep(5); return '\x03'; }],
    ['Stopped. Your notes are untouched.', async () => { embedder.held = false; return ''; }],
    ['> ', 'what colour is the barn\r'], ['The barn is blue.', ''], ['> ', '\r'],
  ])).code).toBe(0);
}, 30_000);
