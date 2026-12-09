/** #3197: in the light theme, LogCard badges and the Overview wisdom card stop painting dark-theme colours. */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dir;
const read = (rel: string) => readFileSync(join(here, '..', rel), 'utf8');

test('LogCard has light-theme inks for every pale badge', () => {
  const css = read('LogCard.module.css');
  for (const cls of ['universalBadge', 'source_fts', 'source_vector', 'source_hybrid']) {
    expect(css).toMatch(new RegExp(`html\\[data-theme="arra-light"\\]\\) \\.${cls} \\{ color: #`));
  }
});

test('the wisdom card reads its colours from --wisdom-* (dark gradient only as the fallback)', () => {
  const src = read('overview/WisdomCard.tsx');
  for (const v of ['--wisdom-frame', '--wisdom-inner', '--wisdom-ink', '--wisdom-tag', '--wisdom-chip']) expect(src).toContain(v);
  expect(src).not.toContain('text-white/95');
});
