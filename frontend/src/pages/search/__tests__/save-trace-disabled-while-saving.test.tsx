// While a save is in flight the button is disabled, so one click makes one trace.
import { expect, test } from 'bun:test';
import { draw } from './kit';

test('idle shows the button, saving disables it', () => {
  expect(draw({ status: 'idle' })).toContain('Save as trace');
  expect(draw({ status: 'idle' })).not.toMatch(/<button[^>]*disabled/);
  expect(draw({ status: 'saving' })).toMatch(/<button[^>]*disabled/);
});
