// `notes give-back` asks for the master token on stdin: none set, none given, a wrong one or another credential is refused, and the
// token is printed nowhere and taken from no argument.
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import '@tests/_support/space-notes-kit.ts';
import { giveBackCommand } from '@/cli/commands/notes-give-back.ts';

const MASTER = 'made-up-master-token', NAMES = ['ORACLE_MCP_HTTP_TOKEN', 'ARRA_API_TOKEN', 'ARRA_API_KEY', 'ARRA_ADMIN_LOGINS'] as const, before = new Map(NAMES.map((name) => [name, process.env[name]]));
const said: string[] = [];
let spies: Array<ReturnType<typeof spyOn>> = [];
beforeEach(() => { said.length = 0; for (const name of NAMES) delete process.env[name]; const keep = (line: unknown) => { said.push(String(line)); }; spies = [spyOn(console, 'log').mockImplementation(keep), spyOn(console, 'error').mockImplementation(keep)]; });
afterEach(() => { for (const [name, value] of before) if (value === undefined) delete process.env[name]; else process.env[name] = value; for (const spy of spies) spy.mockRestore(); });
const run = async (args: string[], token: string) => { said.length = 0; return [await giveBackCommand(args, async () => token), said.join('\n')] as const; };
const FILE = 'ψ/memory/learnings/nothing-there.md';

test('no master token set here: refused, also with an empty one on stdin', async () => {
  for (const token of ['', MASTER]) { const [code, text] = await run([FILE, '--apply'], token); expect([code, text]).toEqual([1, expect.stringContaining('has to be set here as the server has it')]); }
});

test('only the master token opens it, and it is never printed', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = MASTER; process.env.ARRA_ADMIN_LOGINS = 'boss@acme.test';
  for (const token of ['', 'made-up-wrong', 'relic-test-token', 'boss@acme.test', `${MASTER}x`, 'zz\nzz']) for (const more of [[], ['--apply'], ['--undo', '--apply']]) {
    const [code, text] = await run([FILE, ...more], token);
    expect([token, code, text.includes('is needed on stdin'), text.includes(MASTER)]).toEqual([token, 1, true, false]);
  }
  const [code, text] = await run([FILE], `${MASTER}\n`);
  expect([code, text]).toEqual([1, 'Refused: No such file. One file is named by its whole path; a pattern is not taken.']);
});

test('two tokens set and different: only the one the server takes for the master', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = MASTER; process.env.ARRA_API_TOKEN = 'made-up-other-token';
  expect((await run([FILE], 'made-up-other-token'))[1]).toContain('is needed on stdin');
  expect((await run([FILE], MASTER))[1]).toStartWith('Refused: No such file');
});

test('one file, and no token as an argument', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = MASTER;
  for (const args of [[], [FILE, FILE], ['--all'], [FILE, '--token', MASTER], [FILE, `--token=${MASTER}`]]) { const [code, text] = await run(args, MASTER); expect([args.length, code, text.includes('usage:'), text.includes(MASTER)]).toEqual([args.length, 1, true, false]); }
});
