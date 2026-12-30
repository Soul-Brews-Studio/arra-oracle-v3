/** #3369: an awakening the trace already carries is shown; a distilled trace shows it with no form. */
import { expect, test } from 'bun:test';
import { draw, trace } from './kit';
import { DistillPanel } from '../DistillPanel';

test('not distilled yet but with an awakening: the awakening is shown and starts the text', () => {
  const html = draw(<DistillPanel trace={trace('t', { status: 'reviewed', awakening: 'seen before' })} onDistill={() => {}} />);
  expect(html).toContain('data-distilled');
  expect(html).toContain('data-distill-panel');
  expect(html.match(/seen before/g)?.length).toBe(2);   // the awakening block, and the textarea text
});

test('distilled: the awakening, no form; no learning = it says it was kept on the trace only', () => {
  const html = draw(<DistillPanel trace={trace('t', { status: 'distilled', awakening: 'done', distilledToId: null })} onDistill={() => {}} />);
  expect(html).toContain('done');
  expect(html).not.toContain('data-distill-panel');
  expect(html).toContain('data-learning-none');
});

test('raw with no awakening: the form only', () => {
  const html = draw(<DistillPanel trace={trace('t')} onDistill={() => {}} />);
  expect(html).toContain('data-distill-panel');
  expect(html).not.toContain('data-distilled');
});
