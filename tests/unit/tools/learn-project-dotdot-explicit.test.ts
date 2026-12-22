// oracle_learn (vault mode): a project the caller names must be a project name. A segment that is `.` or `..` is a tool
// error, and nothing is written: not in the vault, not beside it, no row.
import { expect, test } from 'bun:test';
import { beside, learn, rowCount, vaultFiles } from './_learn-vault-kit.ts';

const NAMED = ['../..', 'github.com/../..', 'https://github.com/../up', '..', './x', 'owner/..', '../x/y/z', '/tmp/../x'];

test.each(NAMED)('a named project with a dot segment (case %#) is a tool error and writes nothing', async (project) => {
  const before = beside();
  const rows = rowCount();
  const { isError, out } = await learn({ project });
  expect(isError).toBe(true);
  expect(out.success).toBe(false);
  expect(out.error).toContain('Invalid project');
  expect(beside()).toEqual(before);
  expect(vaultFiles()).toEqual([]);
  expect(rowCount()).toBe(rows);
});
