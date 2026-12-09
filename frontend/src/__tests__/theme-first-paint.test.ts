/** index.html sets the theme before the first paint; it must use the same key and names as theme.ts, or a light reload flashes dark. */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DAISY_THEME, THEME_KEY } from '../../shared-ui/src/theme';

const html = readFileSync(join(import.meta.dir, '..', '..', 'index.html'), 'utf8');

test('the first-paint script reads the same key theme.ts saves', () => {
  expect(html).toContain(`localStorage.getItem('${THEME_KEY}')`);
});

test('it writes the same two daisyUI theme names', () => {
  expect(html).toContain(`'${DAISY_THEME.light}'`);
  expect(html).toContain(`'${DAISY_THEME.dark}'`);
});

test('it runs before the app module, so nothing paints first', () => {
  expect(html.indexOf("localStorage.getItem('arra:theme')")).toBeLessThan(html.indexOf('src="/src/main.tsx"'));
});
