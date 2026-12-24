// Session capture (Huginn): a captured session is one learning, written by core's own learn handler on the default
// path under ψ/memory/learnings. The capture passes the lesson and its source, never a file.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { read, root, row, rowCount } from '@tests/_support/note-writers-kit.ts';

const { captureSession } = await import('@/huginn/capture.ts');
const transcript = path.join(root, 'session-one.jsonl');
fs.writeFileSync(transcript, [
  { message: { role: 'assistant', content: 'Decision: every writer of notes keeps its own path shape.' } },
  { message: { role: 'assistant', content: 'Root cause: the note rule is asked only where a caller names a file.' } },
].map((line) => JSON.stringify(line)).join('\n') + '\n');
const statePath = path.join(root, 'data', 'huginn-captures.json');

test('a captured session stores a learning row and its file under ψ/memory/learnings', async () => {
  const result = await captureSession({ transcriptPath: transcript, sessionId: 'session-one', cwd: root, statePath });
  expect(result).toMatchObject({ ok: true, learned: true, sessionId: 'session-one' });
  expect(result.sourceFile).toMatch(/^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_[^/]+\.md$/);
  expect(row(result.learningId!)).toMatchObject({ type: 'learning', source_file: result.sourceFile!, created_by: 'oracle_learn' });
  expect(read(result.sourceFile!)).toContain('every writer of notes keeps its own path shape');
});

test('the same session captured again is skipped and stores nothing more', async () => {
  const before = rowCount();
  const again = await captureSession({ transcriptPath: transcript, sessionId: 'session-one', cwd: root, statePath });
  expect(again).toMatchObject({ ok: true, skipped: 'duplicate' });
  expect(rowCount()).toBe(before);
});
