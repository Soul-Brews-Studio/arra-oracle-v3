/**
 * #3369: the doc-ids lookup reads one space. A document indexed from the same path in another tenant is never
 * offered as the link, and another tenant cannot read the trace at all.
 */
import { expect, test } from 'bun:test';
import { docIds, insertDoc, insertTrace, stamp } from '@tests/_support/trace-doc-ids-kit.ts';

const mine = `docids-mine-${stamp}`;
const theirs = `docids-theirs-${stamp}`;
const path = `ψ/memory/learnings/2026-12-21_shared-${stamp}.md`;

insertDoc(`learning_theirs-${stamp}`, theirs, path);
insertTrace(`t-${stamp}`, mine, { learnings: [path] });

test('a document in another tenant is not offered', async () => {
  expect((await docIds(mine, `t-${stamp}`)).body.ids).toEqual({});
});

test('another tenant cannot read the trace', async () => {
  expect((await docIds(theirs, `t-${stamp}`)).status).toBe(404);
});
