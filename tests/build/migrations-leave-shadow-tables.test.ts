/**
 * No migration makes an index or a trigger on a table that FTS5 keeps for itself (oracle_fts_content, _data, _idx, _docsize, _config).
 * SQLite refuses it in the defensive mode that bun opens every database in: triggers and writes for long, an index from 3.55.0 on. A refused
 * statement in a migration stops the start of every new database. (An index is made at open instead, where it may fail: src/search/fts-lookup.ts.)
 */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';

const FOLDER = path.join(import.meta.dir, '../../src/db/migrations');
const files = fs.readdirSync(FOLDER).filter((name) => name.endsWith('.sql'));
const withoutComments = (sql: string) => sql.replace(/--(?!>).*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const all = files.map((name) => ({ name, sql: withoutComments(fs.readFileSync(path.join(FOLDER, name), 'utf8')) }));
const SHADOWS = 'content|data|idx|docsize|config';

test('no migration makes an index or a trigger on a shadow table of FTS5', () => {
  const searchTables = all.flatMap(({ sql }) => [...sql.matchAll(/CREATE\s+VIRTUAL\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?(\w+)[`"]?\s+USING\s+fts5/gi)].map((m) => m[1]!));
  expect(searchTables).toContain('oracle_fts');
  const onShadow = new RegExp(`CREATE\\s+(?:UNIQUE\\s+)?(?:INDEX|TRIGGER)[^;]*?\\sON\\s+[\`"]?(?:${[...new Set(searchTables)].join('|')})_(?:${SHADOWS})\\b`, 'i');
  expect(onShadow.test('CREATE INDEX i ON oracle_fts_content(c0);')).toBe(true); // the rule itself sees one
  expect(all.filter(({ sql }) => sql.split('--> statement-breakpoint').some((statement) => onShadow.test(statement))).map(({ name }) => name)).toEqual([]);
});
