// oracle_learn (vault mode): the same first words in two projects on one day are two notes. Each gets its own id, file
// and row; neither call fails and no file is left without a row.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import { ctx, projectOf, rowCount, vaultFiles } from './_learn-vault-kit.ts';
import { handleLearn } from '@/tools/learn.ts';

const learn = async (input: Record<string, unknown>) => {
  const res = await handleLearn(ctx, { pattern: 'same words in two projects', ...input } as never);
  return { isError: res.isError === true, out: JSON.parse(res.content[0].text) as { success: boolean; file: string; id: string } };
};

test('a second project with the same slug gets the next id and both rows exist', async () => {
  const first = await learn({});
  const second = await learn({ project: 'Owner/Repo' });
  const third = await learn({ project: 'owner/other' });
  for (const made of [first, second, third]) expect(made.isError).toBe(false);
  expect(new Set([first.out.id, second.out.id, third.out.id]).size).toBe(3);
  expect(projectOf(first.out.id)).toBeNull();
  expect(projectOf(second.out.id)).toBe('github.com/owner/repo');
  expect(projectOf(third.out.id)).toBe('github.com/owner/other');
  for (const made of [first, second, third]) expect(fs.existsSync(made.out.file)).toBe(true);
  expect(vaultFiles().length).toBe(3);
  expect(rowCount()).toBe(3);
  expect(second.out.file.endsWith(`${second.out.id.replace('learning_', '')}.md`)).toBe(true);
});
