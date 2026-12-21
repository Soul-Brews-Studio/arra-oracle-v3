// #3353 phase 2c: a family/ directory (other oracles' copies) is not the vault's own knowledge. Reached nested inside
// ψ/memory or through an in-vault symlink to ψ/family, the walker skips it by default.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAllMarkdownFiles } from '@/indexer/collectors.ts';

test('default: ψ/memory/learnings/family and an in-vault link to ψ/family are not walked', () => {
  delete process.env.ORACLE_INDEX_FAMILY;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'walk-family-'));
  const put = (rel: string) => { const f = path.join(root, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '# x'); };
  put('repo/ψ/memory/learnings/own.md');
  put('repo/ψ/memory/learnings/family/x.md');
  put('repo/ψ/family/other/y.md');
  fs.symlinkSync(path.join(root, 'repo/ψ/family'), path.join(root, 'repo/ψ/memory/linked'));
  const got = getAllMarkdownFiles(path.join(root, 'repo/ψ/memory')).map((f) => path.relative(root, f));
  expect(got).toEqual(['repo/ψ/memory/learnings/own.md']);
});
