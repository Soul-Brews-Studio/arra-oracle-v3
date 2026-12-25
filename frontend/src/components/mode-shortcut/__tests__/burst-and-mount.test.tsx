// The burst shows the new mode's name with its sparks, and the shortcut is mounted once in Studio's shell.
import '../../__tests__/mode-kit';
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { ModeBurst } from '../ModeBurst';

test('the burst names the mode and draws sparks', () => {
  const html = renderToStaticMarkup(<ModeBurst label="Advanced" onDone={() => {}} />);
  expect(html).toContain('data-mode-burst');
  expect(html).toContain('>Advanced<');
  expect(html.match(/mode-burst-spark/g)?.length).toBeGreaterThan(20);
});

test('StudioShell mounts the shortcut', () => {
  expect(readFileSync(join(import.meta.dir, '..', '..', 'StudioShell.tsx'), 'utf8')).toContain('<ModeShortcut />');
});
