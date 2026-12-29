/** The indexes of before have an end: a person can move them to the Trash. Never the newest whole one, never without a yes, and nothing is ever removed. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { takeTurn } from '@/own/at-work.ts';
import { TOOLS } from '@/own/agent-tools.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { dataDir } from '@tests/_support/own-index.ts';

const NAMES = ['2026-01-01-10.00.00', '2026-01-02-10.00.00', '2026-01-03-10.00.00', '2026-01-04-10.00.00-damaged', '2026-01-05-10.00.00-unfinished'];
const NEWEST = NAMES[2]!, OLDER = NAMES.filter((name) => name !== NEWEST), HERE = { SSH_CONNECTION: '' }, ASKED = 'Move them to the Trash?';
const beforeOf = (own: OwnArra) => path.join(dataDir(own), 'before'), there = (dir: string) => fs.readdirSync(dir).sort();

/** `size`: of each old index, a file with nothing in it that takes no room. */
async function withOldOnes(name: string, names = NAMES, size = 3 * 1024 * 1024): Promise<OwnArra> {
  const own = ownArra(name);
  await own.arra(['remember', 'The spare key is with Auntie Muai.']);
  for (const one of names) {
    const dir = path.join(beforeOf(own), one);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, one.endsWith('unfinished') ? 'arra.json' : 'oracle.db'), one);
    if (!one.endsWith('unfinished')) fs.truncateSync(path.join(dir, 'oracle.db'), size);
  }
  fs.mkdirSync(path.join(own.home, '.Trash'));
  return own;
}

test.if(process.platform === 'darwin')('after a yes all but the newest whole one lie in the Trash, and what lay there stays', async () => {
  const own = await withOldOnes('tidy'), trash = path.join(own.home, '.Trash'), taken = path.join(trash, `arra index ${NAMES[0]}`);
  fs.mkdirSync(taken);
  fs.mkdirSync(path.join(beforeOf(own), 'my own folder'));
  const { code, shown } = await own.atTerminal(['again', '--tidy'], [[ASKED, 'yes\r']], { env: HERE });
  expect([code, shown]).toEqual([0, expect.stringContaining('The disk has the room again when you empty the Trash.')]);
  for (const name of OLDER) expect(shown.slice(0, shown.indexOf(ASKED))).toContain(`   ${name}  `);
  expect(there(beforeOf(own))).toEqual([NEWEST, 'my own folder']);
  expect(there(trash)).toEqual([...OLDER.map((name) => `arra index ${name}`), `arra index ${NAMES[0]} (2)`].sort());
  expect(there(taken)).toEqual([]);
  expect((await own.arra(['where is the spare key'])).out).toContain('Auntie Muai');
}, 30_000);

test.if(process.platform === 'darwin')('without a yes, and without a person, nothing moves', async () => {
  const own = await withOldOnes('tidy-no');
  for (const key of ['no\r', '\r', '\x04']) expect(await own.atTerminal(['again', '--tidy'], [[ASKED, key]], { env: HERE })).toEqual({ code: 1, shown: expect.stringContaining('I moved nothing.') });
  const { code, out } = await own.arra(['again', '--tidy'], { env: HERE, input: 'yes\n' });
  expect([code, out]).toEqual([1, expect.stringContaining('that is for a person to say, at a terminal')]);
  expect([there(beforeOf(own)), there(path.join(own.home, '.Trash'))]).toEqual([NAMES, []]);
}, 30_000);

test('where there is no Trash it says where they lie and what can be typed, and moves nothing', async () => {
  const own = await withOldOnes('tidy-ssh'), { code, out } = await own.arra(['again', '--tidy'], { env: { SSH_CONNECTION: 'x' } });
  expect([code, there(beforeOf(own))]).toEqual([1, NAMES]);
  expect(out).toEndWith(`for good:\n   rm -r ${OLDER.map((name) => `~/arra/.arra/before/${name}`).join(' ')}\n`);
});

test('not while a start-over is at work', async () => {
  const own = await withOldOnes('tidy-busy'), endTurn = takeTurn(dataDir(own));
  const { code, out } = await own.arra(['again', '--tidy'], { env: HERE });
  endTurn();
  expect([code, out, there(beforeOf(own))]).toEqual([1, 'I moved nothing. Another start-over is at work just now.\n', NAMES]);
});

test('the only one is kept, and an agent has no such tool', async () => {
  const own = await withOldOnes('tidy-one', [NEWEST]), { code, out } = await own.arra(['again', '--tidy'], { env: HERE });
  expect([code, out.split('\n')[0], there(beforeOf(own))]).toEqual([0, 'There is no older index to move away.', [NEWEST]]);
  expect(Object.keys(TOOLS).filter((name) => /again|tidy|index/.test(name))).toEqual([]);
});

test('a start-over speaks of one that is bigger than the index in use, from the first one on', async () => {
  const own = await withOldOnes('tidy-said', [NEWEST], 200 * 1024 * 1024), { out } = await own.arra(['again']);
  expect(out).toMatch(/2 indexes of before lie in ~\/arra\/\.arra\/before, 20\d MB together\. I never delete one\. To move the older ones to the Trash: arra again --tidy\n$/);
});
