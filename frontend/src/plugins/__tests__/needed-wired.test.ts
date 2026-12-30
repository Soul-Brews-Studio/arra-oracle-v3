/**
 * #3164: both switches ask before they force. The pages fetch when they mount and bun has no DOM to click in, so, like
 * the zebra check (shared-ui zebra-rows.test.tsx), the wiring is read in source: each switch goes through
 * changeOrForce, and neither page calls changePlugin itself, which would skip the dialog. What a page does with a
 * cancelled switch-off needs no check here: changeOrForce answers null for it, and the type-check refuses a page that
 * reads a result without looking.
 */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const page = (path: string) => readFileSync(join(import.meta.dir, '..', '..', path), 'utf-8');

for (const file of ['pages/Plugins.tsx', 'pages/plugins/PluginDetail.tsx']) {
  test(`${file}: the switch goes through changeOrForce`, () => {
    const source = page(file);
    expect(source).toMatch(/import \{ changeOrForce \} from '(\.\.\/)+plugins\/needed'/);
    expect(source).toMatch(/await changeOrForce\(/);
    expect(source).not.toMatch(/\bchangePlugin\b/);
  });
}
