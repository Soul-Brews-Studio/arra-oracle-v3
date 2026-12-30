import { afterAll, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import { sandbox } from '@tests/indexer/retro-ids/harness.ts';

const learning = (what: string) => `---\nid: learning_shared_note\n---\n# Shared\n\nThe ${what} vault wrote this learning text, long enough to be stored as a document.\n`;
const LEARNING = 'ψ/memory/learnings/shared.md';

test('two documents with one id in one run: the sorted-first copy wins even when the filesystem lists it last', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  sb.write(sb.vaults, `github.com/Acme/aaa/${LEARNING}`, learning('first'));
  sb.write(sb.vaults, `github.com/Acme/zzz/${LEARNING}`, learning('last'));
  // A filesystem may list entries in any order: make this one list them backwards.
  const real = fs.readdirSync;
  const spy = spyOn(fs, 'readdirSync').mockImplementation(((...args: Parameters<typeof real>) => {
    const out = (real as (...a: unknown[]) => unknown[])(...args);
    return [...out].reverse();
  }) as typeof fs.readdirSync);
  const warnings: string[] = [];
  const warn = console.warn;
  console.warn = (...a: unknown[]) => { warnings.push(a.join(' ')); };
  try { await sb.index(sb.vaults); } finally { console.warn = warn; spy.mockRestore(); }

  const row = sb.rows().find((r) => r.id === 'learning_shared_note')!;
  expect(row.source_file).toBe(`github.com/Acme/aaa/${LEARNING}`);
  expect(sb.texts().learning_shared_note).toContain('The first vault');
  const lines = warnings.filter((w) => w.includes('duplicate ids in one run'));
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain('1 document(s) skipped');
}, 60_000);
