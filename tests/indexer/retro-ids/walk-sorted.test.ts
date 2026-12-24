import { expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAllMarkdownFiles } from '@/indexer/collectors.ts';

test('the markdown walk lists files in sorted order however the filesystem lists them', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-walk-sorted-'));
  const real = fs.readdirSync;
  const spy = spyOn(fs, 'readdirSync').mockImplementation(((...args: Parameters<typeof real>) => [...(real as (...a: unknown[]) => unknown[])(...args)].reverse()) as typeof fs.readdirSync);
  try {
    for (const name of ['c.md', 'a.md', 'b.md']) fs.writeFileSync(path.join(tmp, name), `# ${name}\n`);
    fs.mkdirSync(path.join(tmp, 'sub'));
    fs.writeFileSync(path.join(tmp, 'sub', 'z.md'), '# z\n');
    expect(getAllMarkdownFiles(tmp).map((f) => path.relative(tmp, f))).toEqual(['a.md', 'b.md', 'c.md', path.join('sub', 'z.md')]);
  } finally {
    spy.mockRestore();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
