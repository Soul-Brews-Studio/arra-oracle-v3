// A migration runs on live data at the next server start, so it must not drop a table or make one that is already there (#3457).
// `drizzle-kit generate` drafts exactly that today: its snapshots stop at 0030, so the draft recreates the whole schema.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const FOLDER = 'src/db/migrations';
/** Statements that were reviewed one by one, as `<file>: <statement>`, each with its reason. */
const ALLOWED: Record<string, string> = {
  '0006_magenta_screwball: drops decisions': 'from March 2026, applied long ago; a new database runs it before it holds anything',
};

/** Tables a migration drops, renames away, or makes although an earlier one made them. */
function problems(files: Array<{ tag: string; sql: string }>): string[] {
  const madeBy = new Map<string, string>(), found: string[] = [];
  const statement = /\b(CREATE\s+(?:VIRTUAL\s+)?TABLE(?:\s+IF\s+NOT\s+EXISTS)?|DROP\s+TABLE(?:\s+IF\s+EXISTS)?)\s+[`"'[]?(\w+)|\bALTER\s+TABLE\s+[`"'[]?(\w+)[`"'\]]?\s+RENAME\s+TO\b/gi;
  for (const { tag, sql } of files) {
    for (const [, verb, table, renamed] of sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ').matchAll(statement)) {
      if (renamed) found.push(`${tag}: renames ${renamed}`);
      else if (/^DROP/i.test(verb!)) found.push(`${tag}: drops ${table}`);
      else if (madeBy.has(table!.toLowerCase())) found.push(`${tag}: makes ${table}, which ${madeBy.get(table!.toLowerCase())} already made`);
      else madeBy.set(table!.toLowerCase(), tag);
    }
  }
  return found;
}

const committed = () => {
  const journal = JSON.parse(fs.readFileSync(path.join(FOLDER, 'meta', '_journal.json'), 'utf8')) as { entries: Array<{ tag: string }> };
  return journal.entries.map(({ tag }) => ({ tag, sql: fs.readFileSync(path.join(FOLDER, `${tag}.sql`), 'utf8') }));
};

test('no migration drops, renames or remakes a table, except the reviewed ones', () => {
  expect(problems(committed())).toEqual(Object.keys(ALLOWED));
});

test('every migration file is in the journal: one that is not would never run, and never be checked here', () => {
  const files = fs.readdirSync(FOLDER).filter((name) => name.endsWith('.sql')).map((name) => name.slice(0, -4)).sort();
  expect(files).toEqual(committed().map(({ tag }) => tag).sort());
});

test.each([
  ['a draft that recreates a table', 'CREATE TABLE `oracle_documents` (`id` text);', 'makes oracle_documents, which 0000_unknown_viper already made'],
  ['with IF NOT EXISTS', 'create table if not exists "settings" (k text);', 'makes settings, which'],
  ['DROP TABLE', 'DROP TABLE IF EXISTS search_log;', 'drops search_log'],
  ['the rebuild drizzle writes for a changed column', 'CREATE TABLE `__new_tenants` (id text);\nDROP TABLE `tenants`;\nALTER TABLE `__new_tenants` RENAME TO `tenants`;', 'drops tenants'],
])('refused: %s', (_name, sql, message) => {
  expect(problems([...committed(), { tag: '9999_new', sql }]).join('\n')).toContain(`9999_new: ${message}`);
});

test('a new table and a new column are fine, and a comment is not a statement', () => {
  const sql = '-- DROP TABLE tenants\nCREATE TABLE brand_new (id text);\nALTER TABLE tenants ADD COLUMN x text;';
  expect(problems([...committed(), { tag: '9999_new', sql }])).toEqual(Object.keys(ALLOWED));
});
