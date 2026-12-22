// Every `private-store` command needs the space's own token (#3436), from the environment or a closed file, never an argument.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, names, seedNotes, seedShared, sharedRows } from '@tests/_support/private-cli-kit.ts';
import { folderOf, KEYS, local, todo } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const IDS = names('relic', 3);
seedNotes('relic', IDS);
await seedShared([{ id: IDS[0]!, space: 'relic' }]);
const before = await sharedRows();
const dir = tempDir('private-token-');
afterAll(async () => { await closeLanceStores(); await local.stop(); });

const COMMANDS = () => [
  apply('fill', 'relic'), apply('move-old-rows', 'relic', '--side-file', path.join(dir, 'side')), apply('undo-move', 'relic', '--side-file', path.join(dir, 'side')),
  apply('backup', 'relic', '--to', path.join(dir, 'copy')), apply('restore', 'relic', '--from', path.join(dir, 'copy')), ['status', '--space', 'relic'],
];

test.each([['no token', null], ['a wrong token', 'wrong-made-up-token'], ['another space\'s token', KEYS.cedar!]])('%s: every command refuses and opens nothing', async (_name, token) => {
  for (const argv of COMMANDS()) {
    const { code, out } = await cli(argv, { token });
    expect([argv[0], code]).toEqual([argv[0], 1]);
    expect(out).toMatch(/token/);
    expect(out).not.toContain(token ?? 'relic-made-up-token');
  }
  expect([fs.existsSync(folderOf('relic')), todo(), local.asked, fs.readdirSync(dir)]).toEqual([false, [], [], []]);
  expect(await sharedRows()).toEqual(before);
});

test('a token typed as an argument is refused and not repeated', async () => {
  for (const argv of [['fill', '--space', 'relic', '--token', KEYS.relic!], ['fill', '--space', 'relic', KEYS.relic!]]) {
    const { code, out } = await cli(argv, { token: null });
    expect(code).toBe(1);
    expect(out).not.toContain(KEYS.relic!);
  }
});

test('a token file counts only when others cannot read it', async () => {
  const file = path.join(dir, 'token');
  fs.writeFileSync(file, `${KEYS.relic}\n`, { mode: 0o644 });
  fs.chmodSync(file, 0o644);
  const open = await cli(['fill', '--space', 'relic', '--token-file', file], { token: null });
  expect([open.code, open.out.includes('chmod 600')]).toEqual([1, true]);
  fs.chmodSync(file, 0o600);
  expect((await cli(['fill', '--space', 'relic', '--token-file', file], { token: null })).code).toBe(0);
});
