/** #3164: switching off a plugin that others need is answered 409 + dependents; the Studio opens the kit dialog with them. */
import { afterEach, expect, test } from 'bun:test';
import { hangUp, serve, t } from './deps-kit';
import { dialog, needing } from './needed-kit';
import { changeOrForce } from '../needed';

afterEach(hangUp);

test('the dialog names the plugin and lists every dependent, with a danger button to go on', async () => {
  serve(needing('viz-data', ['views', 'brain-view']));
  const { opened, ask } = dialog(false);
  await changeOrForce('viz-data', { enabled: false }, t, ask);
  expect(opened).toEqual([{
    title: 'Turn off viz-data anyway?',
    body: '2 plugins are on and need viz-data: views, brain-view. They stop working until viz-data is on again.',
    confirm: 'Turn off anyway',
    danger: true,
  }]);
});

test('one dependent reads in the singular', async () => {
  serve(needing('viz-data', ['views']));
  const { opened, ask } = dialog(false);
  await changeOrForce('viz-data', { enabled: false }, t, ask);
  expect(opened.map((options) => options.body)).toEqual(['views is on and needs viz-data. It stops working until viz-data is on again.']);
});
