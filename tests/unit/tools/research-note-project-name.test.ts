// oracle_research_note (vault mode): `project` and `repo` reach oracle_learn as the note's named project, so one that
// is not a project name is a tool error and nothing is written.
import { expect, test } from 'bun:test';
import path from 'node:path';
import { beside, ctx, projectOf, rowCount, vault, vaultFiles } from './_learn-vault-kit.ts';
const { handleOracleResearchNote } = await import('@/tools/oracle.ts');

test.each([{ project: '../..' }, { repo: '../..' }, { repo: 'github.com/../..' }, { project: 'own\\er/repo' }, { repo: 'owner/re\u0000po' }])('a project or repo that is not a project name (case %#) is a tool error, nothing written', async (input) => {
  const before = beside();
  const rows = rowCount();
  const res = await handleOracleResearchNote(ctx, { title: 'A research note', ...input });
  expect(res.isError).toBe(true);
  expect(JSON.parse(res.content[0].text).error).toContain('Invalid project');
  expect(beside()).toEqual(before);
  expect(vaultFiles()).toEqual([]);
  expect(rowCount()).toBe(rows);
});

test('a plain repo is the note\'s project and folder', async () => {
  const res = await handleOracleResearchNote(ctx, { title: 'A plain research note', repo: 'github.com/Owner/Repo' });
  const out = JSON.parse(res.content[0].text) as { file: string; id: string };
  expect(res.isError).not.toBe(true);
  expect(path.dirname(out.file)).toBe(path.join(vault, 'github.com/owner/repo', 'ψ', 'memory', 'learnings'));
  expect(projectOf(out.id)).toBe('github.com/owner/repo');
});
