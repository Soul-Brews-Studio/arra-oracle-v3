import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runImport } from '@/cli/commands/data-import.ts';
import { exported } from './fixture.ts';

function edit(out: string, change: (m: Record<string, unknown>) => void) {
  const f = path.join(out, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  change(m);
  fs.writeFileSync(f, JSON.stringify(m));
}

test('a newer manifest format is rejected', async () => {
  const { out, to } = await exported('newer');
  edit(out, (m) => { m.format = 2; });
  expect(() => runImport({ exportDir: out, to })).toThrow(/format 2 is newer/);
  expect(fs.existsSync(to)).toBe(false);
});

test('an unknown manifest format is rejected', async () => {
  const { out, to } = await exported('unknown-format');
  edit(out, (m) => { m.format = 'x'; });
  expect(() => runImport({ exportDir: out, to })).toThrow(/format x is not/);
});

test('a journal with more migrations than this checkout is rejected', async () => {
  const { out, to } = await exported('journal');
  edit(out, (m) => { m.journalEntries = 99999; });
  expect(() => runImport({ exportDir: out, to })).toThrow(/99999 migrations/);
  expect(fs.existsSync(to)).toBe(false);
});
