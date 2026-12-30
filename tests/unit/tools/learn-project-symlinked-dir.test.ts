// oracle_learn (vault mode): a link inside the vault that leads out of it, sitting where the project's folder would be,
// is refused, and the error says the folder leaves the vault: the name itself is a fine project name. Nothing is
// written through it.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { learn, outer, rowCount, tree, vault } from './_learn-vault-kit.ts';

const elsewhere = path.join(outer, 'elsewhere');
fs.mkdirSync(elsewhere, { recursive: true });
fs.mkdirSync(path.join(vault, 'github.com', 'owner'), { recursive: true });
fs.symlinkSync(elsewhere, path.join(vault, 'github.com', 'owner', 'linked'));
fs.symlinkSync(elsewhere, path.join(vault, 'github.com', 'linkedowner'));
fs.symlinkSync(path.join(outer, 'not-there'), path.join(vault, 'github.com', 'owner', 'dangling'));

test.each(['owner/linked', 'linkedowner/repo', 'owner/dangling'])('a project folder that is a link out (case %#) is refused and nothing goes through the link', async (project) => {
  const rows = rowCount();
  const { isError, out } = await learn({ project });
  expect(isError).toBe(true);
  expect(out.success).toBe(false);
  expect(out.error).toContain('leaves the vault');
  expect(out.error).not.toContain('Invalid project');
  expect(out.error).not.toContain(outer);
  expect(tree(elsewhere)).toEqual([]);
  expect(fs.existsSync(path.join(outer, 'not-there'))).toBe(false);
  expect(rowCount()).toBe(rows);
});

test('the same project named through `source` writes nothing through the link either', async () => {
  const { isError } = await learn({ source: 'rrr: owner/linked' });
  expect(isError).toBe(true);
  expect(tree(elsewhere)).toEqual([]);
});

test('a link that stays inside the vault is still a project folder', async () => {
  fs.mkdirSync(path.join(vault, 'github.com', 'owner', 'real'), { recursive: true });
  fs.symlinkSync(path.join(vault, 'github.com', 'owner', 'real'), path.join(vault, 'github.com', 'owner', 'alias'));
  const { isError, out } = await learn({ project: 'owner/alias' });
  expect(isError).toBe(false);
  expect(fs.realpathSync(out.file!).startsWith(path.join(fs.realpathSync(vault), 'github.com', 'owner', 'real') + path.sep)).toBe(true);
});
