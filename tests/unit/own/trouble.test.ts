/** What a person reads when the index fails: each kind of error has its own line, and only SQLite's own words for damage are called damage. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { Refused, trouble, troubleLines, troubleOf } from '@/own/trouble.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = tempDir('trouble-'), before = process.env.ORACLE_REPO_ROOT;
beforeAll(() => { process.env.ORACLE_REPO_ROOT = dir; });
afterAll(() => { if (before === undefined) delete process.env.ORACLE_REPO_ROOT; else process.env.ORACLE_REPO_ROOT = before; });

const coded = (code: string, message = 'something') => Object.assign(new Error(message), { code });
/** As the database's own error comes to whoever asked: behind another one. */
const behind = (cause: Error) => new Error("Failed to run the query 'PRAGMA journal_mode = WAL'", { cause });
function errorOf(work: () => unknown): unknown { try { work(); } catch (error) { return error; } throw new Error('nothing went wrong'); }

describe('trouble', () => {
  test('a file that is no database is damaged, one that somebody else holds is not', () => {
    const file = path.join(dir, 'letter.db'), held = path.join(dir, 'held.db');
    fs.writeFileSync(file, 'A letter to a friend.\n'.repeat(400));
    expect(troubleOf(errorOf(() => new Database(file).query('SELECT 1 FROM x').get()))).toBe('damaged');
    const one = new Database(held), other = new Database(held);
    one.exec('CREATE TABLE x (y); BEGIN EXCLUSIVE');
    const busy = errorOf(() => other.exec('INSERT INTO x VALUES (1)'));
    expect(troubleOf(busy)).toBe('busy');
    expect(trouble(behind(busy as Error), 'I read it later.')).toBe('Another program has my index for itself just now. I read it later.');
    one.close(); other.close();
  });

  const FULL = 'The disk is full. Your notes are not touched. Make room. Then type the same once more.';
  const LINES: Array<[code: string, line: string]> = [
    ['SQLITE_CORRUPT', 'My index is damaged. Your notes are files and are not touched. To make it anew: arra again'],
    ['SQLITE_NOTADB', 'My index is damaged. Your notes are files and are not touched. To make it anew: arra again'],
    ['SQLITE_FULL', FULL],
    ['SQLITE_IOERR_SHMSIZE', FULL], // as a full disk was seen
    ['ENOSPC', FULL],
    ['SQLITE_READONLY', `I may not write in ${dir}. To let me: chmod -R u+rwX ${dir}`],
    ['EACCES', `I may not write in ${dir}. To let me: chmod -R u+rwX ${dir}`],
    ['SQLITE_IOERR_READ', 'My index did not answer: something. If that stays so, type: arra again'], // a table that is missing comes this way too
    ['EEXIST', 'EEXIST something To see more: ARRA_VERBOSE=1 arra ...'],
  ];
  for (const [code, line] of LINES) test(code, () => expect(trouble(behind(coded(code)))).toBe(line));

  test('a refusal says its own words, and an unknown error those of whoever saw it first', () => {
    expect(trouble(new Refused('No.'))).toBe('No.');
    expect(trouble(behind(new Error('the moon is full\nat line 3')))).toBe('the moon is full');
  });

  test('one place that is closed is named, and only that one is opened: the rest of the disk is none of mine', () => {
    const shut = path.join(tempDir('trouble-shut-'), 'letters');
    fs.mkdirSync(shut, { mode: 0o000 });
    const why = troubleLines(errorOf(() => fs.readdirSync(shut)));
    fs.chmodSync(shut, 0o700);
    expect(why).toBe(`I may not read ${shut}.\n   To let me: chmod u+rx ${shut}`);
  });

  test('a private space that is not named, and another list than before: what to type', () => {
    expect(trouble(new Error('1 folder(s) in ψ/tenants belong to a private space, but ORACLE_PRIVATE_SPACES does not name it here')))
      .toStartWith('Some of my notes belong to a private space, and this shell does not say which spaces are private. Nothing was opened. To open them: ORACLE_PRIV');
    expect(trouble(new Error('ORACLE_PRIVATE_SPACES is not the same list as the one before')))
      .toStartWith('This shell names other private spaces than the last one that opened me. Nothing was opened.');
  });
});
