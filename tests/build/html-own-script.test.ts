/** No page written in src/ or cli/src/ loads a script, a style or a module from another host: arra's pages work without the internet. */
import { expect, test } from 'bun:test';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '../..');
const FOREIGN = /<(?:script|link|iframe)\b[^>]*?\s(?:src|href)=\\?["'`]?(?:https?:)?\/\/[^>]*|\b(?:unpkg\.com|jsdelivr\.net|esm\.sh|cdnjs\.cloudflare\.com)\b/gi;
const foreign = (text: string): string[] => text.match(FOREIGN) ?? [];

test('no foreign script or style in the source', async () => {
  const found: string[] = [];
  let read = 0;
  for (const dir of ['src', 'cli/src']) for await (const file of new Bun.Glob('**/*.{ts,tsx,html,js,mjs}').scan(join(ROOT, dir))) {
    read += 1;
    for (const hit of foreign(await Bun.file(join(ROOT, dir, file)).text())) found.push(`${dir}/${file}: ${hit.slice(0, 100)}`);
  }
  expect(read).toBeGreaterThan(500);
  expect(found).toEqual([]);
});

test('what it finds, and what it leaves', () => {
  for (const bad of ['<script src="https://a.test/x.js">', "<script crossorigin src='//a.test/x.js'>", '<link rel="stylesheet" href="http://a.test/x.css">', 'import("https://esm.sh/react")']) expect(foreign(bad)).toHaveLength(1);
  for (const good of ['<script src="/api/v1/docs/start.js">', '<a href="https://a.test/">', '<link rel="icon" href="data:,">']) expect(foreign(good)).toEqual([]);
});
