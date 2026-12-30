// oracle_handoff (the MCP tool, no vault set): the handoff is a file under the repo's ψ/inbox/handoff and the answer
// names it. The tool takes `content` and `slug` only: it has no `sourceFile` to send.
import { expect, test } from 'bun:test';
import { exists, read, rowCount, toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';

const { handleHandoff, handoffToolDef } = await import('@/tools/handoff.ts');

test('the tool writes ψ/inbox/handoff/<date>_<time>_<slug>.md and answers its path', async () => {
  const { isError, out } = toolJson(await handleHandoff(toolContext(), { content: '# Handoff\n\nPick up at the reindex.', slug: 'pick-up' } as never));
  expect(isError).toBe(false);
  expect(out.success).toBe(true);
  expect(out.file).toMatch(/^ψ\/inbox\/handoff\/\d{4}-\d{2}-\d{2}_\d{2}-\d{2}_pick-up\.md$/);
  expect(out.message).toContain('Handoff written');
  expect(read(out.file)).toBe('# Handoff\n\nPick up at the reindex.');
});

test('a handoff with no slug is named after its content', async () => {
  const { out } = toolJson(await handleHandoff(toolContext(), { content: 'Second handoff of the day' } as never));
  expect(out.success).toBe(true);
  expect(out.file).toStartWith('ψ/inbox/handoff/');
  expect(exists(out.file)).toBe(true);
});

test('the tool has no sourceFile argument and stores no note row', () => {
  expect(Object.keys(handoffToolDef.inputSchema.properties)).not.toContain('sourceFile');
  expect(rowCount()).toBe(0);
});
