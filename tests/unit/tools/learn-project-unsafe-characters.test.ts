// oracle_learn (vault mode): a backslash, a control character, an empty segment and an over-long value are not a project
// name. Named by the caller: a tool error, nothing written. Derived from `source`: dropped, the note has no project.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { beside, learn, projectOf, rowCount, vault, vaultFiles } from './_learn-vault-kit.ts';

const LONG = 'r'.repeat(300);
const NAMED: Array<[string, string]> = [
  ['a backslash', 'own\\er/repo'],
  ['a backslash in a bare name', 'a\\b'],
  ['a NUL', 'owner/re\u0000po'],
  ['a newline', 'owner/re\npo'],
  ['an empty segment', 'a//b'],
  ['an over-long value', `owner/${LONG}`],
  ['an over-long bare name', LONG],
];

test.each(NAMED)('named with %s: a tool error, nothing written', async (_label, project) => {
  const before = beside();
  const files = vaultFiles();
  const rows = rowCount();
  const { isError, out } = await learn({ project });
  expect(isError).toBe(true);
  expect(out.error).toContain('Invalid project');
  expect(beside()).toEqual(before);
  expect(vaultFiles()).toEqual(files);
  expect(rowCount()).toBe(rows);
});

const DERIVED: Array<[string, string]> = [
  ['a backslash', 'rrr: own\\er/repo'],
  ['a NUL', 'rrr: owner/re\u0000po'],
  ['an over-long value', `rrr: owner/${LONG}`],
  ['a control character', 'from github.com/owner/re\u0007po'],
];

test.each(DERIVED)('derived with %s: dropped, the note has no project', async (_label, source) => {
  const before = beside();
  const { isError, out } = await learn({ source });
  expect(isError).toBe(false);
  expect(beside()).toEqual(before);
  expect(path.dirname(out.file!)).toBe(path.join(vault, '_universal', 'ψ', 'memory', 'learnings'));
  expect(projectOf(out.id!)).toBeNull();
});
