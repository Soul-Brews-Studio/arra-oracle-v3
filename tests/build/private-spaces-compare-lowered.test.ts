// #3383: privateSpaces() returns lowercased ids. Every comparison with a stored tenant_id must fold it too:
// no notInArray(<tenantId column>, privateSpaces) and no hidden.has(<owner>) without toLowerCase().
import { expect, test } from 'bun:test';
import { Glob } from 'bun';

test('no site compares privateSpaces() with an unfolded tenant id', async () => {
  const bad: string[] = [];
  for await (const f of new Glob('src/**/*.ts').scan('.')) {
    const text = await Bun.file(f).text();
    if (!text.includes('privateSpaces')) continue;
    text.split('\n').forEach((line, i) => {
      if (/notInArray\(\s*\w+\.tenantId\b/.test(line)) bad.push(`${f}:${i + 1}`);
      if (/hidden\.has\(\s*\w+\s*\)/.test(line)) bad.push(`${f}:${i + 1}`);
    });
  }
  expect(bad).toEqual([]);
});
