// After a save the button area shows "Saved as trace" and a link to /traces/<id>, and no button.
import { expect, test } from 'bun:test';
import { draw } from './kit';

test('saved: text plus a link to the trace, no button', () => {
  const markup = draw({ status: 'saved', traceId: 'tr-9' });
  expect(markup).toContain('Saved as trace');
  expect(markup).toContain('href="/traces/tr-9"');
  expect(markup).not.toContain('data-save-trace');
});
