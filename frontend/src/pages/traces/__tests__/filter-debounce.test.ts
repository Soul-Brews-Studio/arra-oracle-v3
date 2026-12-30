/** #3369: the text and project filters ask the server once typing pauses, and not at all when nothing changed. */
import { expect, test } from 'bun:test';
import { applyTyped, debounce } from '../listState';

test('calls inside the pause collapse to one, with the last arguments', async () => {
  const seen: string[] = [];
  const typed = debounce((q: string) => seen.push(q), 20);
  typed('a'); typed('au'); typed('auth');
  expect(seen).toEqual([]);
  await Bun.sleep(40);
  expect(seen).toEqual(['auth']);
});

test('cancel drops a call still waiting', async () => {
  const seen: string[] = [];
  const typed = debounce((q: string) => seen.push(q), 10);
  typed('x'); typed.cancel();
  await Bun.sleep(25);
  expect(seen).toEqual([]);
});

test('applyTyped: the same filter object when nothing changed, the project trimmed', () => {
  const f = { status: 'all', project: 'acme/repo', query: 'auth' };
  expect(applyTyped(f, 'auth', ' acme/repo ')).toBe(f);
  expect(applyTyped(f, 'auth2', 'acme/repo')).toEqual({ status: 'all', project: 'acme/repo', query: 'auth2' });
});
