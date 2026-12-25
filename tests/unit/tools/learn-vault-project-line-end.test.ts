// oracle_learn (vault mode): a named project with a line break first or last is a tool error and no folder is made.
import { expect, test } from 'bun:test';
import { learn, rest, rowCount, tree, vault } from './_learn-vault-kit.ts';

test.each(['github.com/a/b\n', '\ngithub.com/a/b', 'a/b\r\n', 'a/b\u2028', 'a/b\u0085'])('project with a control character at an end (case %#) is refused, nothing written', async (project) => {
  const before = { rest: rest(), vault: tree(vault), rows: rowCount() };
  const { isError, out } = await learn({ project });
  expect(isError).toBe(true);
  expect(out.error).toContain('Invalid project');
  expect({ rest: rest(), vault: tree(vault), rows: rowCount() }).toEqual(before);
});
