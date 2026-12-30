/** `arra | head -2`: whoever reads closes the pipe before arra is done. No command says a word about that, and each does its work to the end. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { notesIn } from '@tests/_support/own-index.ts';

const own = ownArra('closed-pipe');
own.put('notes/duck.md', 'The duck lays eggs near the pond.\n');
own.put('notes/goose.md', 'The goose sleeps in the chapel.\n');

/** The reader is gone before the first word (`true`), or after the first line. */
async function piped(line: string, reader: string) {
  const code = path.join(own.home, 'code');
  const { err } = await own.type(`{ ${line}; echo $? > ${code}; } | ${reader}`);
  return { err, code: fs.readFileSync(code, 'utf8').trim() };
}

const LINES = ['arra ~/notes', 'arra', 'arra where does the goose sleep', 'arra remember "The well is dry."', 'arra forget that', 'arra again', 'arra help', 'arra --help',
  'arra --version', 'arra ask --help', 'arra plugins'];
test('no command complains about a closed pipe', async () => {
  for (const reader of ['true', 'head -n 1']) for (const line of LINES) expect({ line, reader, ...await piped(line, reader) }).toEqual({ line, reader, err: '', code: '0' });
}, 60_000);

test('nor when what goes wrong is written into the pipe too', async () => {
  expect(await piped('arra ~/not-there 2>&1', 'true')).toEqual({ err: '', code: '1' });
}, 20_000);

test('what was asked for is done, though nobody read about it', async () => {
  await piped('arra remember "The bell rings at noon."', 'true');
  own.put('notes/heron.md', 'The heron stands in the reeds.\n');
  await piped('arra ~/notes', 'true');
  expect(notesIn(own)).toHaveLength(4);
}, 20_000);
