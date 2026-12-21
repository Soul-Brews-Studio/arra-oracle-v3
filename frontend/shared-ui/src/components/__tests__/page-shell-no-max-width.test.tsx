// PageShell has no maxWidth escape hatch (grid review 2026-12-21): pages pick a width token. The one caller (Debug)
// asked for 1700px, wider than the 1200px column, so it never applied; it now says width="wide".
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { PageShell } from '../PageShell';

test('a stray maxWidth prop no longer caps the page, and Debug uses a width token', () => {
  const props = { width: 'wide', maxWidth: '1700px' } as unknown as Parameters<typeof PageShell>[0];
  expect(renderToStaticMarkup(<PageShell {...props}><p>x</p></PageShell>)).not.toContain('max-width:1700px');
  const debug = readFileSync(join(import.meta.dir, '../../../../src/pages/Debug.tsx'), 'utf8');
  expect(debug).not.toContain('maxWidth=');
  expect(debug).toContain('<PageShell width="wide"');
});
