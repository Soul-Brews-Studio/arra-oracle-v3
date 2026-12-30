// Health answers with an error that is not about the space: the pages stay, and the line above them names the status instead of "no answer in 5s".
import { server } from './studio-page';
import './mode-kit';
import { mount } from './dom-kit';
import { expect, test } from 'bun:test';
import { BackendGate } from '../BackendGate';

test('an answer that is an error is not "no answer"', async () => {
  let status = 503;
  server.answer = () => Response.json({ error: 'made-up trouble' }, { status });
  const studio = await mount(<BackendGate><p>made-up page</p></BackendGate>);
  expect(studio.text()).toContain('answers with an error (503)');
  expect(studio.text()).toContain('made-up page');
  expect(studio.text()).not.toContain('no answer');
  status = 200;
  await studio.press('Check now');
  expect(studio.text()).toBe('made-up page');
  await studio.unmount();
});
