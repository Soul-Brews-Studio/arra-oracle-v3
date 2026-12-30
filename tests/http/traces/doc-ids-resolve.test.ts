/**
 * #3369: a trace stores found paths, not document ids. GET /api/traces/:id/doc-ids finds the document each path was
 * indexed as: a learning split into sections opens at its first section, an absolute checkout path finds the
 * root-relative source_file, a superseded document is skipped, and a path with no document is left out.
 */
import { expect, test } from 'bun:test';
import { docIds, insertDoc, insertTrace, stamp } from '@tests/_support/trace-doc-ids-kit.ts';

const tenant = `docids-${stamp}`;
const learning = `ψ/memory/learnings/2026-12-21_split-${stamp}.md`;
const whole = `ψ/memory/learnings/2026-12-21_whole-${stamp}.md`;
const retro = `ψ/memory/retrospectives/2026-12/21/10.00_r-${stamp}.md`;
const absolute = `/Users/x/Code/github.com/acme/repo/${whole}`;

insertDoc(`learning_split-${stamp}_1`, tenant, learning);
insertDoc(`learning_split-${stamp}_0`, tenant, learning);
insertDoc(`learning_whole-old-${stamp}`, tenant, whole, `learning_whole-${stamp}`);
insertDoc(`learning_whole-${stamp}`, tenant, whole);
insertDoc(`retro_${stamp}_1`, tenant, retro);
insertTrace(`t-${stamp}`, tenant, { files: [absolute], learnings: [learning, 'ψ/memory/learnings/not-indexed.md'], retros: [retro] });

test('each found path maps to the id of its first live document; an unindexed path is left out', async () => {
  const { status, body } = await docIds(tenant, `t-${stamp}`);
  expect(status).toBe(200);
  expect(body.ids).toEqual({
    [absolute]: `learning_whole-${stamp}`,
    [learning]: `learning_split-${stamp}_0`,
    [retro]: `retro_${stamp}_1`,
  });
});

test('an unknown trace is a 404', async () => {
  expect((await docIds(tenant, `missing-${stamp}`)).status).toBe(404);
});
