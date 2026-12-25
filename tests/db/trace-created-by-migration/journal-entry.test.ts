import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from 'bun:test';
import { MIGRATION_0060, T1_0060 } from './_at0059.ts';

const MIGRATIONS = path.join(import.meta.dir, '..', '..', '..', 'src', 'db', 'migrations');

test('the journal lists idx 60 right after 0059 with its own `when`, and the tag names the file', () => {
  const journal = JSON.parse(fs.readFileSync(path.join(MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: Array<{ idx: number; tag: string; when: number }> };
  const at = journal.entries.findIndex((e) => e.tag === '0060_trace_created_by');
  expect(journal.entries[at - 1].tag).toBe('0059_member_blocks');
  expect(journal.entries[at]).toMatchObject({ idx: 60, when: MIGRATION_0060 });
  expect(journal.entries[at].when).not.toBe(T1_0060);
  expect(journal.entries[at].when).toBeGreaterThan(journal.entries[at - 1].when);
  expect(fs.existsSync(path.join(MIGRATIONS, '0060_trace_created_by.sql'))).toBe(true);
  const sql = fs.readFileSync(path.join(MIGRATIONS, '0060_trace_created_by.sql'), 'utf8');
  const statements = sql.split('--> statement-breakpoint').map((s) => s.replace(/^--(?!>).*$/gm, '').trim()).filter(Boolean);
  expect(statements.length).toBe(3);
  expect(statements.every((s) => /^(ALTER TABLE `trace_log` ADD COLUMN|CREATE (UNIQUE )?INDEX IF NOT EXISTS)/.test(s))).toBe(true);
});
