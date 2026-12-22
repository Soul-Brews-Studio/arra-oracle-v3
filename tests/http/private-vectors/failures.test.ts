// A vector that cannot be written never costs the note, and nothing is lost: a failed embedder, a crash, a token changed on the way (#3436).
import { afterAll, afterEach, expect, test } from 'bun:test';
import path from 'node:path';
import { ask, catchUpIdle, embedAnswer, ENV, KEYS, learn, local, meaning, send, stored, todo } from '@tests/_support/private-live-kit.ts';
import { reindex } from '@tests/_support/private-live-notes.ts';
import { privateTokenAccepted } from '@/middleware/private-token-mark.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { retryPause } from '@/vector/private-catch-up.ts';
import { consoleOf } from '@tests/_support/private-store-kit.ts';

afterAll(local.stop);
let later = 0;
retryPause.now = () => Date.now() + later;
const pauseOver = () => { later += retryPause.maxMs; };
afterEach(async () => { await catchUpIdle(); pauseOver(); local.answer = embedAnswer; process.env.ORACLE_TENANT_TOKENS = ENV.ORACLE_TENANT_TOKENS; });

test('the embedder is down: the note is saved, search answers by keyword and says why, and the next call writes the vector', async () => {
  local.answer = (input) => new Response(`no: ${input[0]}`, { status: 500 });
  let id = '';
  const printed = await consoleOf(async () => { id = await learn('relic', 'A made-up quokka note about amber'); });
  expect(id).toBeTruthy();
  expect(todo()).toEqual([{ space: 'relic', id, tries: 1 }]);
  expect(printed).toContain('the private embedder did not answer (500)');
  expect(printed).toMatch(/first is note:[0-9a-f]{12}/);
  expect(printed).not.toMatch(/quokka|relic/);
  const { body } = await ask('relic', 'GET', '/api/search?q=quokka');
  expect(body.results.map((hit: { id: string }) => hit.id)).toEqual([id]);
  expect(body.vectorAvailable).toBe(false);
  local.answer = embedAnswer;
  pauseOver();
  await ask('relic', 'GET', '/api/tiers');
  expect(todo()).toEqual([]);
  expect(await meaning('relic', 'zzz amber')).toEqual([id]);
});

test('one note the embedder refuses does not hold the others back', async () => {
  local.answer = (input) => (input.some((text) => text.includes('poison')) ? new Response('no', { status: 400 }) : embedAnswer(input, null as never));
  await reindex('relic', { a: 'made-up birds', bad: 'made-up poison', c: 'made-up cloud' });
  for (let i = 0; i < 5; i++) { pauseOver(); await ask('relic', 'GET', '/api/tiers'); }
  expect((await stored('relic')).map((row) => row.id)).toEqual(expect.arrayContaining(['a', 'c']));
  expect(todo().map((row) => row.id)).toEqual(['bad']);
  local.answer = embedAnswer;
  pauseOver();
  await ask('relic', 'GET', '/api/tiers');
  expect(todo()).toEqual([]);
});

test('a process that dies between the note and its vector: the next process writes it', async () => {
  const program = `
    const { reindex } = await import('@tests/_support/private-live-notes.ts');
    await reindex('relic', { crashed: 'made-up text about dew' });
    process.kill(process.pid, 'SIGKILL');`;
  // the kit opens a database of its own in the child; this one is pointed at ours
  const child = Bun.spawn(['bun', '-e', program.replace('const { reindex }', `const kit = await import('@tests/_support/private-live-kit.ts'); kit.dbMod.resetDefaultDatabaseForTests(${JSON.stringify(ENV.ORACLE_DB_PATH)}); process.env.ORACLE_DATA_DIR = ${JSON.stringify(ENV.ORACLE_DATA_DIR)}; const { reindex }`)],
    { cwd: path.join(import.meta.dir, '../../..'), stdout: 'ignore', stderr: 'pipe' });
  await child.exited;
  expect(child.signalCode).toBe('SIGKILL');
  expect(todo().map((row) => row.id)).toEqual(['crashed']);
  await ask('relic', 'GET', '/api/tiers');
  expect(todo()).toEqual([]);
  expect(await meaning('relic', 'zzz dew')).toEqual(['crashed']);
});

test('the token is changed while a job runs: the job shows it again for each batch and stops', async () => {
  await reindex('relic', Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`late-${i}`, `made-up elm${i}`])));
  let batches = 0;
  local.answer = (input, request) => { batches += 1; process.env.ORACLE_TENANT_TOKENS = 'relic=another-made-up-token,cedar=x,birch=y'; return embedAnswer(input, request); };
  await ask('relic', 'GET', '/api/tiers');
  expect(batches).toBe(1);
  expect(todo()).toHaveLength(24); // 40 less the one batch that had begun
  expect((await ask('relic', 'GET', '/api/tiers', undefined, KEYS.relic)).status).toBe(400);
});

test('a note changed while its old text is being embedded ends with its new meaning', async () => {
  let once = true;
  local.answer = async (input, request) => {
    if (once) { once = false; await reindex('cedar', { moving: 'made-up fern' }); }
    return embedAnswer(input, request);
  };
  await reindex('cedar', { moving: 'made-up gorse' });
  await ask('cedar', 'GET', '/api/tiers');
  expect(todo().filter((row) => row.space === 'cedar')).toEqual([]);
  expect(await meaning('cedar', 'zzz fern')).toEqual(['moving']);
  expect(await meaning('cedar', 'zzz gorse')).toEqual([]);
});

test('a call that ends while a job is failing starts no second try inside the pause; a call after it writes both', async () => {
  let first = true;
  local.answer = async (input, request) => {
    if (!first) return embedAnswer(input, request);
    first = false;
    await send('cedar', 'POST', '/api/learn', { pattern: 'A made-up second note about heath' });
    return new Response('no', { status: 500 });
  };
  await learn('cedar', 'A made-up first note about iris');
  expect(todo().filter((row) => row.space === 'cedar')).toHaveLength(2);
  pauseOver();
  await ask('cedar', 'GET', '/api/tiers');
  await ask('cedar', 'GET', '/api/tiers');
  expect(todo().filter((row) => row.space === 'cedar')).toEqual([]);
});

test('the job does not live on the call that started it: its own frame has no space and no mark', async () => {
  const seen: Array<[string | undefined, boolean]> = [], warn = console.warn;
  local.answer = () => new Response('no', { status: 500 });
  console.warn = (line: string) => { if (line.includes('stopped until the next call')) seen.push([currentTenantId(), privateTokenAccepted('cedar')]); };
  try { await learn('cedar', 'A made-up note about juniper'); } finally { console.warn = warn; }
  expect(seen).toEqual([[undefined, false]]);
});
