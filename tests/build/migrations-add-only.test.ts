// A migration runs on live data at the next server start, so it must not drop a table or make one that is already there (#3457).
// `drizzle-kit generate` drafts exactly that today: its snapshots stop at 0030, so the draft recreates the whole schema and drops the
// tables that left it for a plugin (forum, schedule). A dropped or renamed column, and DELETE FROM, lose data in the same way.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const FOLDER = 'src/db/migrations';
/** Statements that were reviewed one by one, as `<file>: <statement>`, each with its reason. */
const ALLOWED: Record<string, string> = {
  '0006_magenta_screwball: drops decisions': 'from March 2026, applied long ago; a new database runs it before it holds anything',
};

/** What a trigger does runs later, when a note is written or deleted, not in the migration. */
const TRIGGER = /\bCREATE\s+(?:TEMP(?:ORARY)?\s+)?TRIGGER\b[\s\S]*?\bEND\s*(?:;|$)/gi;

/** Tables a migration drops, renames away, or makes although an earlier one made them. */
function problems(files: Array<{ tag: string; sql: string }>): string[] {
  const madeBy = new Map<string, string>(), found: string[] = [];
  const statement = /\b(CREATE\s+(?:VIRTUAL\s+)?TABLE(?:\s+IF\s+NOT\s+EXISTS)?|DROP\s+TABLE(?:\s+IF\s+EXISTS)?)\s+[`"'[]?(\w+)|\bALTER\s+TABLE\s+[`"'[]?(\w+)[`"'\]]?\s+(RENAME|DROP)\b|\bDELETE\s+FROM\s+[`"'[]?(\w+)/gi;
  for (const { tag, sql } of files) {
    for (const [, verb, table, altered, how, emptied] of sql.replace(/--> statement-breakpoint/g, ';').replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ').replace(TRIGGER, ' ').matchAll(statement)) {
      if (emptied) found.push(`${tag}: deletes from ${emptied}`);
      else if (altered) found.push(`${tag}: ${how!.toLowerCase()} in ${altered}`);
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

test('no migration drops, renames or remakes a table or column, or deletes rows, except the reviewed ones', () => {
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
  ['a dropped column', 'ALTER TABLE `settings` DROP COLUMN `value`;', 'drop in settings'],
  ['a renamed column', 'ALTER TABLE settings RENAME COLUMN a TO b;', 'rename in settings'],
  ['a renamed table', 'ALTER TABLE settings RENAME TO old_settings;', 'rename in settings'],
  ['deleted rows', 'DELETE FROM `settings` WHERE 1;', 'deletes from settings'],
  ['a dropped table between two triggers without a closing semicolon', 'CREATE TRIGGER a AFTER DELETE ON x BEGIN SELECT 1; END--> statement-breakpoint\nDROP TABLE tenants;--> statement-breakpoint\nCREATE TRIGGER b AFTER DELETE ON x BEGIN SELECT 1; END;', 'drops tenants'],
  ['deleted rows after a trigger', 'CREATE TRIGGER t AFTER DELETE ON tenants BEGIN\n  DELETE FROM settings;\nEND;\nDELETE FROM tenants;', 'deletes from tenants'],
  ['the rebuild drizzle writes for a changed column', 'CREATE TABLE `__new_tenants` (id text);\nDROP TABLE `tenants`;\nALTER TABLE `__new_tenants` RENAME TO `tenants`;', 'drops tenants'],
])('refused: %s', (_name, sql, message) => {
  expect(problems([...committed(), { tag: '9999_new', sql }]).join('\n')).toContain(`9999_new: ${message}`);
});

test('a new table and a new column are fine, and a comment is not a statement', () => {
  const sql = '-- DROP TABLE tenants\nCREATE TABLE brand_new (id text);\nALTER TABLE tenants ADD COLUMN x text;';
  expect(problems([...committed(), { tag: '9999_new', sql }])).toEqual(Object.keys(ALLOWED));
});
