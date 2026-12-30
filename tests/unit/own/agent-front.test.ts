/** What an agent leaves open all day passes lines on and has nothing open. The second program comes and goes: no question is lost, and none is begun twice. */
import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const ROOT = path.resolve(import.meta.dir, '../../..'), SECOND = path.join(ROOT, 'tests/_support/second-program.ts');
const DRIVE = `import { waitForAgent } from '${ROOT}/src/own/agent-front.ts'; await waitForAgent([process.execPath, '${SECOND}']); process.exit(7);`;
interface Said { id?: number; result?: { content?: Array<{ text: string }>; isError?: boolean; instructions?: string }; error?: { message: string } }

const running: Bun.Subprocess[] = [];
afterEach(() => { for (const one of running.splice(0)) one.kill(); });

function front(env: Record<string, string> = {}) {
  const dir = tempDir('agent-front-'), log = path.join(dir, 'log'), open = path.join(dir, 'open'), said: Said[] = [];
  fs.writeFileSync(log, '');
  const run = Bun.spawn([process.execPath, '-e', DRIVE], { env: { ...process.env, LOG: log, OPEN: open, ...env }, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' });
  running.push(run);
  void (async () => {
    let rest = '';
    for await (const part of run.stdout.pipeThrough(new TextDecoderStream())) {
      const lines = (rest + part).split('\n');
      rest = lines.pop()!;
      said.push(...lines.map((line) => JSON.parse(line) as Said));
    }
  })();
  const send = (message: object) => { run.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`); run.stdin.flush(); };
  const until = async (is: () => boolean) => { for (const end = Date.now() + 8000; !is() && Date.now() < end;) await Bun.sleep(1); };
  const answer = async (id: number) => { await until(() => said.some((one) => one.id === id)); return said.find((one) => one.id === id); };
  const call = (id: number, name = 'echo') => { send({ id, method: 'tools/call', params: { name } }); return answer(id); };
  const did = (word: string) => fs.readFileSync(log, 'utf8').split('\n').filter((line) => line.startsWith(word));
  const alive = () => did('start').map((line) => Number(line.slice(6))).filter((pid) => { try { process.kill(pid, 0); return true; } catch { return false; } });
  return {
    run, said, send, until, answer, call, did, alive, open,
    hello: () => { send({ id: 0, method: 'initialize', params: { clientInfo: { name: 'agent' } } }); return answer(0); },
    left: () => until(() => alive().length === 0),
  };
}

test('a question at any moment, also when the second program leaves just then, is answered once and begun once', async () => {
  const { call, hello, did, said } = front({ QUIET: '20' }), ids = Array.from({ length: 60 }, (_, n) => n + 1);
  expect((await hello())?.result?.instructions).toBe('made up');
  for (const id of ids) {
    expect((await call(id))?.result?.content?.[0]?.text).toBe(`echo ${id}`);
    await Bun.sleep(14 + id % 12);
  }
  expect(said.map((one) => one.id)).toEqual([0, ...ids]); // the hello of each second program is not passed on
  expect(did('begin')).toEqual(ids.map((id) => `begin ${id}`));
  expect(did('start').length).toBeGreaterThan(5);
  expect([did('hello').length, new Set(did('hello')), did('ready').length]).toEqual([did('start').length, new Set(['hello agent']), did('start').length - 1]);
}, 30_000);

test('questions that come together are answered by one of them', async () => {
  const { answer, hello, send, did, left } = front();
  await hello();
  await left();
  for (const id of [1, 2, 3]) send({ id, method: 'tools/call', params: { name: 'echo' } });
  for (const id of [1, 2, 3]) expect((await answer(id))?.result?.content?.[0]?.text).toBe(`echo ${id}`);
  expect(did('start')).toHaveLength(2);
});

test('one that is killed in the middle: the agent is told to ask again, and is answered then', async () => {
  const { call, hello, did } = front();
  await hello();
  expect(await call(1, 'die')).toMatchObject({ result: { isError: true, content: [{ text: 'Something ended me while I was at this. Ask the same once more.' }] } });
  expect(did('begin')).toEqual(['begin 1']); // it may have been done: that is for the agent to find out
  expect((await call(2))?.result?.content?.[0]?.text).toBe('echo 2');
});

test('one that does not start is tried again, and then the agent is told why', async () => {
  const { hello, did } = front({ SAYS: 'No arra lives in ~/arra any more.' });
  expect((await hello())?.error?.message).toBe('I cannot start. No arra lives in ~/arra any more.');
  expect(did('start')).toHaveLength(3);
});

test('what was called off gets no answer, and a ping needs no second program', async () => {
  const { answer, call, hello, send, said, did, left, open, until } = front();
  await hello();
  send({ id: 1, method: 'tools/call', params: { name: 'slow' } });
  await until(() => did('begin').length === 1);
  send({ method: 'notifications/cancelled', params: { requestId: 1 } });
  fs.writeFileSync(open, '');
  await left();
  const starts = did('start').length;
  send({ id: 2, method: 'ping' });
  expect(await answer(2)).toMatchObject({ result: {} });
  expect(did('start')).toHaveLength(starts);
  await call(3);
  expect(said.map((one) => one.id)).toEqual([0, 2, 3]);
});

test('when the input ends the last answer still comes, and both are gone', async () => {
  const { answer, hello, send, run, open, alive, until, did } = front();
  await hello();
  send({ id: 1, method: 'tools/call', params: { name: 'slow' } });
  await until(() => did('begin').length === 1);
  run.stdin.end();
  fs.writeFileSync(open, '');
  expect((await answer(1))?.result?.content?.[0]?.text).toBe('slow 1');
  expect(await run.exited).toBe(7);
  expect(alive()).toEqual([]);
});

test('when the front is killed the second one ends too', async () => {
  const { hello, run, left, alive } = front({ QUIET: '60000' });
  await hello();
  expect(alive()).toHaveLength(1);
  run.kill('SIGKILL');
  await left();
  expect(alive()).toEqual([]);
});
