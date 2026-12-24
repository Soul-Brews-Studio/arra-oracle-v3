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

test.each(['/srv/arra/oracle.db', '/data/oracle.db', path.join(process.cwd(), 'oracle.db'), 'oracle.db', '/tmpfoo/oracle.db', `${root}/../../../../../../../../srv/oracle.db`])('only the temp folder holds a scratch database: %s', (file) => {
  expect(open('push', file)).toThrow('not in the temp folder');
});

// drizzle.config.ts itself is what drizzle-kit reads: load it as drizzle-kit does, with the command as the first argument.
test.each([['push', undefined, 'ORACLE_DB_PATH is not set'], ['push', '/srv/arra/oracle.db', 'not in the temp folder'], ['push', path.join(root, 'scratch.db'), ''], ['generate', undefined, '']])(
  'drizzle.config.ts asks the guard: %s with %p', async (command, file, refusal) => {
    const loader = path.join(root, 'load.ts');
    await Bun.write(loader, `const { default: config } = await import(${JSON.stringify(path.resolve('drizzle.config.ts'))}); console.log(config.dbCredentials.url);`);
    const env = { ...process.env, DATABASE_URL: '/srv/arra/oracle.db' } as Record<string, string | undefined>;
    if (file) env.ORACLE_DB_PATH = file; else delete env.ORACLE_DB_PATH;
    const run = Bun.spawnSync([process.execPath, loader, command], { env, stdout: 'pipe', stderr: 'pipe' });
    if (refusal) { expect(run.exitCode).not.toBe(0); expect(run.stderr.toString()).toContain(refusal); expect(run.stdout.toString()).toBe(''); }
    else expect([run.exitCode, run.stdout.toString().trim()]).toEqual([0, file ?? ':memory:']);
  });

test('a command that opens no database is not refused, and gets no live path', () => {
  for (const command of ['generate', 'check']) expect(open(command)()).toBe(':memory:');
});

test('package.json has no short command that opens a database: only generate is left', async () => {
  const { scripts } = await Bun.file('package.json').json() as { scripts: Record<string, string> };
  expect(Object.values(scripts).filter((script) => script.includes('drizzle-kit'))).toEqual(['bunx drizzle-kit generate']);
});
