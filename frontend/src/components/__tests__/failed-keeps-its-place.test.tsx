// "Load it again" stays where it is while it loads: the keyboard keeps its place, and a second press asks nothing twice.
import './mode-kit';
import { mount } from './dom-kit';
import { act } from 'react';
import { expect, test } from 'bun:test';
import { Failed } from '../Failed';

test('it says that it loads, asks once, and can be pressed again after that', async () => {
  const waiting: Array<() => void> = [];
  const page = await mount(<Failed title="Made-up list" error={new Error('made-up trouble')} onRetry={() => new Promise<void>((done) => { waiting.push(done); })} />);
  await page.press('Load it again');
  expect(page.text()).toBe('Made-up listmade-up troubleLoading…');
  await page.press('Loading…');
  expect(waiting).toHaveLength(1);
  await act(async () => { waiting[0]!(); });
  await page.press('Load it again');
  expect(waiting).toHaveLength(2);
  await page.unmount();
});
