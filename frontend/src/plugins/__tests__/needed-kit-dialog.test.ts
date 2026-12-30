/** #3164: the dialog a refused switch-off opens is the kit's own askConfirm, not a modal of this page's making. */
import { afterEach, expect, test } from 'bun:test';
import { calls, hangUp, serve, t } from './deps-kit';
import { needing, posts } from './needed-kit';
import { changeOrForce } from '../needed';

afterEach(hangUp);

test('with no stand-in, a refusal mounts the kit dialog into the document', async () => {
  // bun has no DOM. askConfirm (shared-ui AppDialog) starts by making its host <div>: a document that records that and
  // stops there shows which dialog was opened, without a page to draw it in.
  const page = globalThis as { document?: unknown };
  const made: string[] = [];
  page.document = { createElement: (tag: string) => { made.push(tag); throw new Error('no page to draw a dialog in'); } };
  try {
    serve(needing('viz-data', ['views']));
    await expect(changeOrForce('viz-data', { enabled: false }, t)).rejects.toThrow('no page to draw a dialog in');
  } finally {
    delete page.document;
  }
  expect(made).toEqual(['div']);
  expect(posts(calls)).toHaveLength(1);   // the refused request only: nothing was forced
});
