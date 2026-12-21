// #3353 phase 2c: ORACLE_INDEX_FAMILY=1 brings family/ back into the walk.
import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAllMarkdownFiles } from '@/indexer/collectors.ts';

afterEach(() => { delete process.env.ORACLE_INDEX_FAMILY; });

test('ORACLE_INDEX_FAMILY=1 walks the nested family dir and the in-vault link to ψ/family', () => {
  process.env.ORACLE_INDEX_FAMILY = '1';
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-family-flag-'));
  const put = (rel: string) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '# x'); };
  put('repo/ψ/memory/learnings/family/x.md');
  put('repo/ψ/family/other/y.md');
  fs.symlinkSync(path.join(root, 'repo/ψ/family'), path.join(root, 'repo/ψ/memory/linked'));
  const got = getAllMarkdownFiles(path.join(root, 'repo/ψ/memory')).map((f) => path.relative(root, f));
  expect(got).toContain('repo/ψ/memory/learnings/family/x.md');
  expect(got).toContain('repo/ψ/memory/linked/other/y.md');
});
