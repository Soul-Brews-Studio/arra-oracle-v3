// #3328: POST /api/learn with a caller's sourceFile that already exists (and no id) looped forever: the only exit was
// "id free AND file absent", and a fixed existing path is never absent. It hung the server.
import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { postLearn, repoRoot } from './_tenant-kit.ts';

test('an existing caller sourceFile answers 409 at once', async () => {
  writeFileSync(path.join(repoRoot, 'ψ/memory/learnings/taken.md'), 'already here\n');
  const res = await postLearn({ pattern: 'x', sourceFile: 'ψ/memory/learnings/taken.md' });
  expect(res.status).toBe(409);
  expect(res.body.error).toBe('Learning sourceFile already exists');
}, 2000);
