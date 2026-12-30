// oracle_trace_distill over MCP: the note it makes and every row made from it are the caller's space's.
import { expect, test } from 'bun:test';
import { dbMod, toolJson } from '@tests/_support/note-writers-kit.ts';
import { allIn, found, runWithTenant, seedTrace, SPACES, spacesOf } from '@tests/_support/space-notes-kit.ts';

const { handleOracleTraceDistill } = await import('@/tools/oracle.ts');

test.each([...SPACES, 'default'])('a distill in %s makes a note of that space', async (space) => {
  seedTrace(`mcp-${space}`, space);
  const answer = toolJson(await runWithTenant(space, () => handleOracleTraceDistill({ traceId: `mcp-${space}`, awakening: `The ${space} kettle whistles in src/kettle.ts at noon.` })));
  expect(answer).toMatchObject({ isError: false, out: { success: true, status: 'distilled' } });
  const id = answer.out.learningId as string;
  expect(spacesOf(id)).toEqual(allIn(space));
  expect(found(`${space} kettle`, space)).toEqual([id]);
  if (space !== 'default') expect(found(`${space} kettle`, 'default')).toEqual([]);
  expect(dbMod.sqlite.prepare('SELECT tenant_id, distilled_to_id FROM trace_log WHERE trace_id = ?').get(`mcp-${space}`)).toEqual({ tenant_id: space, distilled_to_id: id });
});

test('a note id another space holds is not taken: the note gets the next one, and no file is left without a row', async () => {
  const { handleLearn } = await import('@/server/handlers.ts');
  const first = runWithTenant('cedar', () => handleLearn('Two spaces write the same words'));
  (await import('node:fs')).renameSync(`${process.env.ORACLE_REPO_ROOT}/${first.file}`, `${process.env.ORACLE_REPO_ROOT}/moved.md`);
  const second = handleLearn('Two spaces write the same words');
  expect(second.id).toBe(`${first.id}-2`);
  expect(spacesOf(first.id).row).toBe('cedar');
  expect(spacesOf(second.id).row).toBe('default');
});
