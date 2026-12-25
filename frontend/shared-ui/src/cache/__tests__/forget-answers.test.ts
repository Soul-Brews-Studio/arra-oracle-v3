// Emptying what the browser keeps ends also when one of its stores never answers: the button that waits for it loads the page afterwards.
import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import { cached, forgetAnswers, idbStore, localStore } from '..';

afterEach(() => { mock.restore(); });

test('both stores are emptied, and a silent one is not waited for', async () => {
  const small = spyOn(localStore, 'clear'), big = spyOn(idbStore, 'clear').mockImplementation(() => new Promise(() => {}));
  await forgetAnswers(10);
  expect([small.mock.calls.length, big.mock.calls.length]).toEqual([1, 1]);
});

test('a store that needs its time is waited for: what comes afterwards finds nothing', async () => {
  let empty = false;
  spyOn(idbStore, 'clear').mockImplementation(async () => { await Bun.sleep(5); empty = true; });
  await forgetAnswers();
  expect(empty).toBe(true);
});

test('an answer that is still on its way is given to the page, and not kept', async () => {
  const kept = spyOn(localStore, 'set');
  let arrive = (_: string) => {};
  const read = cached('cedar::made-up', 1000, () => new Promise<string>((done) => { arrive = done; }));
  await Bun.sleep(0); // it has left
  spyOn(idbStore, 'clear').mockImplementation(() => new Promise(() => {})); // a store that takes its time
  const emptied = forgetAnswers(20);
  arrive('only for cedar');
  expect([await read, kept.mock.calls.length]).toEqual(['only for cedar', 0]);
  await emptied;
  await cached('cedar::made-up', 1000, async () => 'asked again');
  expect(kept.mock.calls.length).toBe(1); // later ones are kept as ever
});

test('a kept answer is asked for again behind the page; when that is refused, a page that waits for it hears why', async () => {
  let refuse = () => {};
  const ask = () => cached('cedar::late', 1, () => new Promise<string>((_, no) => { refuse = () => no(new Error('made-up refusal')); }));
  spyOn(localStore, 'get').mockImplementationOnce(async () => ({ v: 'dev', ts: 0, ttl: 1, data: 'old' }) as never);
  expect(await ask()).toBe('old');
  const waits = ask(); // nothing is kept any more
  await Bun.sleep(0);
  refuse();
  await expect(waits).rejects.toThrow('made-up refusal');
});
