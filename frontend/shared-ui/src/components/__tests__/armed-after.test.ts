/** The button that changes the server takes no click right after the question shows, or right after the page comes to the front. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { ARM_MS, armedAfter } from '../armed-after';

const g = globalThis as { window?: unknown; document?: unknown };
const realNow = performance.now;
let now = 0;
let win: EventTarget;
let doc: EventTarget;
beforeEach(() => { win = new EventTarget(); doc = new EventTarget(); g.window = win; g.document = doc; now = 5000; performance.now = () => now; });
afterEach(() => { delete g.window; delete g.document; performance.now = realNow; });

test('not at once, then yes', () => {
  const guard = armedAfter(() => {});
  expect(guard.ready()).toBe(false);
  now += ARM_MS - 1;
  expect(guard.ready()).toBe(false);
  now += 1;
  expect(guard.ready()).toBe(true);
  guard.stop();
});

test('a window that comes to the front, or a tab that is shown, starts the wait again, before anything is drawn', () => {
  const states: boolean[] = [];
  const guard = armedAfter((armed) => states.push(armed));
  for (const [from, name] of [[win, 'focus'], [win, 'pageshow'], [doc, 'visibilitychange']] as const) {
    now += ARM_MS;
    expect(guard.ready()).toBe(true);
    from.dispatchEvent(new Event(name));
    expect([name, guard.ready()]).toEqual([name, false]);
  }
  expect(states).toEqual([false, false, false, false]);
  guard.stop();
  win.dispatchEvent(new Event('focus'));
  expect(states).toHaveLength(4);
});

test('the button is drawn as ready only after the wait', async () => {
  const states: boolean[] = [];
  const guard = armedAfter((armed) => states.push(armed), 5);
  expect(states).toEqual([false]);
  await Bun.sleep(30);
  expect(states).toEqual([false, true]);
  guard.stop();
});

for (const kind of ['pointerdown', 'keydown']) {
  test(`steady ${kind} never makes it ready: each one while it waits starts the wait again; one after it does not`, () => {
    const guard = armedAfter(() => {});
    for (let i = 0; i < 10; i += 1) {
      now += 300;
      win.dispatchEvent(new Event(kind));
      expect(guard.ready()).toBe(false);
    }
    now += ARM_MS;
    win.dispatchEvent(new Event(kind));
    expect(guard.ready()).toBe(true);
    guard.stop();
  });
}
