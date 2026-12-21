/** #3369: a trace that cannot be read (404, a space it is not in) is an alert with the server words, not a crash or a blank page. */
import { expect, test } from 'bun:test';
import { draw } from './kit';
import { NO_EXTRAS } from '../detail';
import { TraceDetailView } from '../TraceDetailView';

test('status error draws the alert, the title and the message, and no distill form', () => {
  const html = draw(<TraceDetailView trace={null} status="error" error="Trace not found" extras={NO_EXTRAS} onDistill={() => {}} />);
  expect(html).toContain('role="alert"');
  expect(html).toContain('Could not load this trace');
  expect(html).toContain('Trace not found');
  expect(html).not.toContain('data-distill-panel');
});
