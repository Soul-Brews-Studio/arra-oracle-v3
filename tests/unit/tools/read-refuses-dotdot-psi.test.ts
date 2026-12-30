// oracle_read: 'repo/psi/../x' is not a note (the psi segment is tested after normalising), and a .git folder is never served.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { handleRead } from '@/tools/read.ts';
import { ctx, root, setup, teardown } from './_read-confine-kit.ts';

const put = (base: string, rel: string, t: string) => { fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true }); fs.writeFileSync(path.join(base, rel), t); };
beforeEach(async () => {
  await setup();
  process.env.GHQ_ROOT = path.join(root, 'ghq');
  put(process.env.GHQ_ROOT, 'github.com/o/r/ψ/memory/a.md', 'NOTE-BODY');
  put(process.env.GHQ_ROOT, 'github.com/o/r/src/secret.ts', 'SOURCE-BODY');
  put(process.env.GHQ_ROOT, 'github.com/o/r/.git/config', 'GIT-CONFIG-BODY');
  put(process.env.GHQ_ROOT, 'github.com/o/r/ψ/.git/config', 'GIT-CONFIG-BODY');
});
afterEach(() => { delete process.env.GHQ_ROOT; teardown(); });

test.each([
  ['github.com/o/r/ψ/../src/secret.ts', 'SOURCE-BODY'], ['github.com/o/r/ψ/../.git/config', 'GIT-CONFIG-BODY'],
  ['github.com/o/r/ψ/memory/../../src/secret.ts', 'SOURCE-BODY'], ['github.com/o/r/ψ/.git/config', 'GIT-CONFIG-BODY'],
])('file=%s is refused', async (file, body) => {
  const r = await handleRead(ctx, { file });
  expect(r.isError).toBe(true);
  expect((r.content[0] as any).text).not.toContain(body);
});

test('the note itself reads', async () => {
  const r = await handleRead(ctx, { file: 'github.com/o/r/ψ/memory/a.md' });
  expect(r.isError).toBeFalsy();
  expect((r.content[0] as any).text).toContain('NOTE-BODY');
});
