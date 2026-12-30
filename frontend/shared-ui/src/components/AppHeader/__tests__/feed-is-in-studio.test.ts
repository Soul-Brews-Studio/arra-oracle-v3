/** Feed is a page of Studio itself: no menu Studio carries sends a person to an address of its own for it. */
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import bakedMenu from '../../../baked-menu';
import { leavesSelfServedApp } from '../external';

test('the built-in menu opens Feed inside Studio', () => {
  const feed = bakedMenu!.items.find((item) => item.label === 'Feed');
  expect([feed?.path, feed?.studio, leavesSelfServedApp({ studio: feed?.studio ?? undefined })]).toEqual(['/feed', 'studio.buildwithoracle.com', false]);
});

test('no source file of Studio names the old address', async () => {
  const root = join(import.meta.dir, '../../../../..');
  const found: string[] = [];
  let read = 0;
  for (const dir of ['src', 'shared-ui/src']) {
    for await (const file of new Bun.Glob('**/*.{ts,tsx}').scan(join(root, dir))) {
      if (file.includes('__tests__')) continue;
      read += 1;
      if ((await Bun.file(join(root, dir, file)).text()).includes('feed.buildwithoracle.com')) found.push(file);
    }
  }
  expect(read).toBeGreaterThan(200);
  expect(found).toEqual([]);
});
