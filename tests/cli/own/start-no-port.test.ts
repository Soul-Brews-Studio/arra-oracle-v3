/** An own arra is no server: nothing that is typed opens a port, and every program that a word started has ended when its answer is there. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { agentOf } from '@tests/_support/own-agent.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const preload = path.resolve(import.meta.dir, '../../_support/programs-and-ports.ts');
const isThere = (pid: number) => { try { return process.kill(pid, 0); } catch { return false; } };

test('no word opens a port, and no program goes on', async () => {
  const here = ownArra('no-port'), log = path.join(here.home, '.programs'), options = { preload, env: { PROGRAMS_LOG: log } };
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  for (const words of [[], ['notes'], ['where is the spare key'], ['remember', 'The well is dry.'], ['forget', 'that'], ['again'], ['again', '--back'],
    ['pack', 'notes'], ['help'], ['list'], ['search', 'key'], ['doctor'], ['health'], ['session', 'list'], ['forget', 'notes']]) {
    const { code, err } = await here.arra(words, options);
    expect([words, code, err]).toEqual([words, 0, '']);
  }
  expect((await here.atTerminal([], [['> ', 'where is the spare key\r'], ['> ', '\r']], options)).code).toBe(0);
  const agent = await agentOf(here, ['~/arra'], options);
  expect((await agent.call('remember', { text: 'The kiln fires on Friday.' })).wrong).toBe(false);
  expect(await agent.end()).toBe(0);
  const lines = fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => line.split(' '));
  expect(lines.length).toBeGreaterThan(17); // one for each above, at least
  expect(lines.filter(([what, pid]) => what === 'port' || isThere(Number(pid)))).toEqual([]);
}, 60_000);
