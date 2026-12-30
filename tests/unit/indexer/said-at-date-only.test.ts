// A re-read keeps a date a date, and hashes it as midnight UTC so no row stored before is rewritten (#3432).
import { expect, test } from 'bun:test';
import { extractNodeHint } from '@/content-types/node.ts';
import { hashFieldsOf } from '@/indexer/index-hash.ts';

const hint = (line: string) => extractNodeHint(`---\n${line}\n---\nbody`, 'learning')!;

test('said_at as a date stays text; a timestamp and the old `date:` key stay milliseconds', () => {
  expect(hint('said_at: 2026-12-22').said_at).toBe('2026-12-22');
  expect(hint('said_at: 2026-12-22T00:00:00.000Z').said_at).toBe(Date.parse('2026-12-22'));
  expect(hint('date: 2026-12-22').said_at).toBe(Date.parse('2026-12-22'));
  const doc = { id: 'a', type: 'learning', source_file: 'a.md', content: 'body', concepts: [], created_at: 1, updated_at: 1, node: hint('said_at: 2026-12-22') };
  expect(hashFieldsOf(doc as never, { project: null, tenantId: 'default', runStart: 2 }).saidAt).toBe(Date.parse('2026-12-22'));
});
