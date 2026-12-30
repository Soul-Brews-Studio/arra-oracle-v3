// A session captured in a space is a note of that space, and an index run for the default space stores nothing of it.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { root } from '@tests/_support/note-writers-kit.ts';
import { allIn, found, reindex, runWithTenant, SPACES, spacesOf } from '@tests/_support/space-notes-kit.ts';

const { captureSession } = await import('@/huginn/capture.ts');

test.each([...SPACES])('a session captured in %s', async (space) => {
  process.env.ORACLE_PRIVATE_SPACES = space === 'relic' ? 'relic' : ''; // while a space is private only that one may keep a capture
  const transcriptPath = path.join(root, `${space}.jsonl`);
  fs.writeFileSync(transcriptPath, Array.from({ length: 12 }, (_, i) => JSON.stringify({ message: { role: 'assistant', content: `Decision ${i}: the ferry${space} leaves src/ferry.ts at dawn, ${'made-up words fill the line. '.repeat(4)}` } })).join('\n') + '\n');
  const made = await runWithTenant(space, () => captureSession({ transcriptPath, cwd: root, statePath: path.join(root, `capture-${space}.json`) }));
  expect(spacesOf(made.learningId!)).toEqual(allIn(space));
  await reindex();
  expect(found(`ferry${space}`, 'default')).toEqual([]);
});
