// oracle_research_note (the MCP tool): the note is stored as a learning through oracle_learn's own write, on the
// default path under ψ/memory/learnings. The tool chooses no file of its own.
import { expect, test } from 'bun:test';
import { read, row, textOf, toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';

const { handleOracleResearchNote } = await import('@/tools/oracle.ts');

test('the tool stores a learning row and its file under ψ/memory/learnings', async () => {
  const { isError, out } = toolJson(await handleOracleResearchNote(toolContext(), {
    title: 'Tool research note', question: 'Does the tool store it?', recommendation: 'Yes, as a learning.',
    repoEvidence: [{ path: 'src/tools/oracle.ts', summary: 'calls handleLearn' }], project: 'github.com/acme/widgets',
  }));
  expect(isError, JSON.stringify(out)).toBe(false);
  expect(out.success).toBe(true);
  const stored = row(out.id)!;
  expect(stored).toMatchObject({ type: 'learning', project: 'github.com/acme/widgets' });
  expect(stored.source_file).toMatch(/^ψ\/memory\/learnings\/\d{4}-\d{2}-\d{2}_[^/]+\.md$/);
  expect(out.file).toEndWith(stored.source_file); // the tool answers the file's full path
  expect(read(stored.source_file)).toContain('Yes, as a learning.');
  expect(textOf(out.id)).toContain('Tool research note');
});

test('a note with no title is refused and nothing is stored', async () => {
  const { isError, out } = toolJson(await handleOracleResearchNote(toolContext(), { recommendation: 'no title' }));
  expect(isError).toBe(true);
  expect(out).toEqual({ success: false, error: 'oracle_research_note requires title' });
});
