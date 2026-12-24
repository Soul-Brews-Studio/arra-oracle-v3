// Session capture (Huginn): the learning's project is read from the session's working directory, through the one
// project rule, and stored lowercased as the server-side writer always stored it.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { root, row } from '@tests/_support/note-writers-kit.ts';

const { captureSession } = await import('@/huginn/capture.ts');
const cwd = path.join(root, 'ghq', 'github.com', 'Acme', 'Widgets', 'src');
fs.mkdirSync(cwd, { recursive: true });
const transcript = path.join(root, 'session-cwd.jsonl');
fs.writeFileSync(transcript, `${JSON.stringify({ message: { role: 'assistant', content: 'Decision: the capture names its project from the working directory.' } })}\n`);

test('a session captured in a repo folder stores that repo as the project', async () => {
  const result = await captureSession({ transcriptPath: transcript, sessionId: 'session-cwd', cwd, statePath: path.join(root, 'data', 'huginn-cwd.json') });
  expect(result).toMatchObject({ ok: true, learned: true });
  expect(row(result.learningId!)).toMatchObject({ project: 'github.com/acme/widgets', source_file: result.sourceFile! });
});
