/** What a part of the program says about a fault is turned into words that help. Nothing of the parts' own language is left in them. */
import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { wentWrong } from '@/own/went-wrong.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const { HOME, ORACLE_DATA_DIR } = process.env;
afterEach(() => { Object.assign(process.env, { HOME, ORACLE_DATA_DIR }); });
const fault = (message: string, more: object = {}) => Object.assign(new Error(message), more);

const FULL = 'The disk is full, so I could not go on. Your notes are not touched. Make some room, then type the same once more.';
const DAMAGED = 'My index is damaged. Your notes are files and are not touched. To make a new index from them: arra again';

describe('known faults', () => {
  test.each([
    ['a damaged index', fault('database disk image is malformed', { code: 'SQLITE_CORRUPT' }), DAMAGED],
    ['a file that is no index', fault('file is not a database', { code: 'SQLITE_NOTADB' }), DAMAGED],
    ['a full disk, said by the database', fault('database or disk is full', { code: 'SQLITE_FULL' }), FULL],
    ['a full disk, said by the system', fault('ENOSPC: no space left on device, write', { code: 'ENOSPC' }), FULL],
    ['a busy index', fault('database is locked', { code: 'SQLITE_BUSY' }), 'Another program holds my index just now. Type the same once more in a moment.'],
  ])('%s', (_name, error, said) => {
    expect(wentWrong(error)).toEqual([said]);
    expect(wentWrong(new Error("Failed to run the query 'SELECT 1'", { cause: error }))).toEqual([said]); // wrapped, as a query does
  });

  test('a private space', () => {
    const said = wentWrong(fault('private space notes found, but ORACLE_PRIVATE_SPACES is not set')).join('\n');
    expect(said).toContain('Nothing was opened.');
    expect(said).toContain('To open them: ORACLE_PRIVATE_SPACES="their,names" arra ...');
  });
});

describe('a place that is closed', () => {
  test.skipIf(process.platform !== 'darwin')('by macOS, which asks the person: no chmod helps there', () => {
    process.env.HOME = tempDir('went-wrong-');
    const place = path.join(process.env.HOME, 'Documents');
    fs.mkdirSync(place);
    expect(wentWrong(fault(`EPERM: operation not permitted, scandir '${place}'`, { code: 'EPERM', path: place }))).toEqual([
      'macOS does not let me into ~/Documents. Your notes are not touched.',
      '   To allow it: System Settings, Privacy & Security, Files and Folders, and there the terminal you type in.']);
  });

  test('that belongs to somebody else', () => {
    const [first, second] = wentWrong(fault("EACCES: permission denied, mkdir '/arra'", { code: 'EACCES', path: '/arra' }));
    expect(first).toBe('I may not write in /, and I need to. Your notes are not touched.');
    expect(second).toMatch(/^ {3}(?:It belongs to somebody else|Its disk can only be read)\.$/);
  });
});

test('a setting that is wrong is named, each on a line', () => {
  const said = 'Invalid configuration:\n - ORACLE_PORT must be a positive integer; received "abc".\n - PORT must be ...';
  const error = fault(said, { name: 'ConfigValidationError' });
  expect(wentWrong(error)).toEqual(['A setting in this shell is wrong, so I did not begin:',
    '   - ORACLE_PORT must be a positive integer; received "abc".', '   - PORT must be ...']);
});

test('what the program says itself is said as it is; of what nobody foresaw the first line, and how to see more', () => {
  expect(wentWrong(new Error('No arra lives in ~/notes. Yours: arra mcp ~/arra'))).toEqual(['No arra lives in ~/notes. Yours: arra mcp ~/arra']);
  const unforeseen = new TypeError('undefined is not an object\n  at somewhere');
  expect(wentWrong(unforeseen)).toEqual(['undefined is not an object', '   To see more: ARRA_VERBOSE=1 arra ...']);
});
