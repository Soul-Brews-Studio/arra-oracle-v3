// drizzle-kit never opens this machine's live data (#3457): no default path, and no other name for a live file gets past.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { realLiveDataDirs } from '@/config/data-dir.ts';
import { drizzleDatabase, isLiveDatabase } from '@/db/drizzle-guard.ts';

const root = tempDir('drizzle-guard-');
const live = path.join(root, 'Live-Data'), other = path.join(root, 'other');
fs.mkdirSync(live); fs.mkdirSync(other);
fs.writeFileSync(path.join(live, 'oracle.db'), 'made up');
fs.symlinkSync(live, path.join(root, 'folder-link'));
fs.symlinkSync(path.join(live, 'oracle.db'), path.join(other, 'file-link.db'));
fs.linkSync(path.join(live, 'oracle.db'), path.join(other, 'hard-link.db'));
const open = (command: string | undefined, file?: string) => () => drizzleDatabase(command, { ORACLE_DB_PATH: file, ORACLE_DATA_DIR: other, DATABASE_URL: path.join(other, 'x.db') }, [live]);

test.each(['push', 'migrate', 'pull', 'studio', 'introspect', 'a-new-command', undefined])('%p needs a scratch file named in ORACLE_DB_PATH', (command) => {
  expect(open(command)).toThrow('ORACLE_DB_PATH is not set');
  expect(open(command, '  ')).toThrow('ORACLE_DB_PATH is not set');
  expect(open(command, path.join(other, 'scratch.db'))()).toBe(path.join(other, 'scratch.db'));
});

test.each([
  ['the file', path.join(live, 'oracle.db')], ['a file that does not exist yet', path.join(live, 'new', 'x.db')], ['the folder', live],
  ['dots', `${other}/../Live-Data/oracle.db`], ['a linked folder', path.join(root, 'folder-link', 'oracle.db')],
  ['a linked folder, new file', path.join(root, 'folder-link', 'new.db')], ['a linked file', path.join(other, 'file-link.db')],
  ['a hard link', path.join(other, 'hard-link.db')], ['another case', path.join(root, 'live-data', 'oracle.db')],
  ['a relative path', path.relative(process.cwd(), path.join(live, 'oracle.db'))],
  ['a file: URL', `file://${live}/oracle.db`], ['a file: URL with one slash', `file:${live}/oracle.db`], ['a sqlite: URL', `sqlite:${live}/oracle.db`],
])('live data by another name: %s', (_name, file) => {
  expect(open('push', file)).toThrow('live data');
});

test('a folder whose name only starts the same is not live', () => {
  expect(isLiveDatabase(path.join(root, 'Live-Data-copy', 'oracle.db'), [live])).toBe(false);
});

test('without a list, the live dirs of this machine are protected', () => {
  for (const dir of realLiveDataDirs()) expect(() => drizzleDatabase('push', { ORACLE_DB_PATH: path.join(dir, 'oracle.db') })).toThrow('live data');
});

test('a command that opens no database is not refused, and gets no live path', () => {
  for (const command of ['generate', 'check']) expect(open(command)()).toBe(':memory:');
});
