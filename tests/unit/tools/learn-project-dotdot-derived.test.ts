// oracle_learn (vault mode): a project derived from `source` that is not a project name is dropped, never an error.
// The note is written inside the vault with no project.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { beside, learn, projectOf, vault, vaultFiles } from './_learn-vault-kit.ts';

const SOURCES = ['rrr: ../..', 'oracle_learn from github.com/../..', 'see github.com/./..', 'rrr: ./x'];

test.each(SOURCES)('a source with a dot segment (case %#) gives a note with no project, inside the vault', async (source) => {
  const before = beside();
  const files = vaultFiles().length;
  const { isError, out } = await learn({ source });
  expect(isError).toBe(false);
  expect(out.success).toBe(true);
  expect(beside()).toEqual(before);
  expect(path.dirname(out.file!)).toBe(path.join(vault, '_universal', 'ψ', 'memory', 'learnings'));
  expect(fs.realpathSync(out.file!).startsWith(fs.realpathSync(vault) + path.sep)).toBe(true);
  expect(vaultFiles().length).toBe(files + 1);
  expect(projectOf(out.id!)).toBeNull();
  expect(fs.readFileSync(out.file!, 'utf-8')).not.toContain('project:');
});
