/**
 * `arra friend me`: a person is shown five notes of their own and says how they will ask for each. The questions are theirs: nobody else can read the file, no
 * pack takes it along, `arra again` leaves it, and at the prompt nothing that is typed here is heard as a question to the arra.
 */
import { beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { atATerminal, type Typing } from '@tests/_support/at-a-terminal.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

setDefaultTimeout(30_000); // several programs one after the other, on a machine that may be busy
const here = ownArra('friend-me'), file = path.join(here.root, '.arra', 'friend.jsonl');
const NOTES: Record<string, string> = {
  'notes/2026-03-01.md': 'The spare key hangs behind the blue cupboard in the hall.',
  'notes/2026-03-02.md': 'We buy bread at Tanin market on Saturday mornings.',
  'notes/2026-03-03.md': 'The plumber is called Lek and he comes on Mondays only.',
  'notes/2026-03-04.md': 'Father takes two of the white pills after his breakfast.',
  'notes/2026-03-05.md': 'The ladder is with Ton until the roof has been painted.',
  'notes/2026-03-06.md': 'Grandmother wants no carnations at all, only jasmine.',
  'notes/2026-03-07.md': 'The neighbours at number nine feed our cat in August.',
  'notes/short.md': 'ok then',
};
const program = [process.execPath, path.resolve(import.meta.dir, '../../_support/friend-words.ts')];
const names = here.environment({ ORACLE_DATA_DIR: path.join(here.root, '.arra'), ORACLE_REPO_ROOT: here.root });
const friend = (words: string, typing: Typing[] = []) => atATerminal([...program, words], { cwd: here.root, env: names }, typing);
const kept = () => fs.readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { q?: string; note?: string });
const CTRL_D = '\x04';
const five = (type: (n: number) => string) => Array.from({ length: 5 }, (_, n) => ({ after: `${n + 1} of 5: `, type: type(n + 1) }));

beforeAll(async () => {
  for (const [name, text] of Object.entries(NOTES)) here.put(name, `${text}\n`);
  expect((await here.arra(['notes'])).code).toBe(0);
});

describe('arra friend me', () => {
  test('without a terminal says how to write the questions by hand, and writes nothing', async () => {
    const run = Bun.spawn([...program, 'me'], { cwd: here.root, env: names, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
    const out = await new Response(run.stdout).text();
    expect(out).toContain('one on each line of ~/arra/.arra/friend.jsonl:');
    expect(JSON.parse(out.split('\n').find((line) => line.startsWith('   {'))!)).toEqual({ q: 'where is the spare key', note: '~/notes/2026-03-05.md' });
    expect([await run.exited, fs.existsSync(file)]).toEqual([1, false]);
  });

  test('shows five notes one after the other, keeps a question for each, and asks them only then', async () => {
    const { code, screen } = await friend('me', five((n) => (n === 2 ? '' : `question ${n} nobody could answer`)));
    expect(code).toBe(0);
    const shown = Object.entries(NOTES).filter(([, text]) => screen.includes(`   ${text}`));
    expect(shown).toHaveLength(5);
    expect(shown.map(([name]) => name)).not.toContain('notes/short.md'); // too little to ask for
    expect(kept().filter(({ q }) => q).map(({ q }) => q)).toEqual([1, 3, 4, 5].map((n) => `question ${n} nobody could answer`));
    expect(kept().every(({ q, note }) => !q || `${note}`.startsWith('~/notes/2026-03-0'))).toBe(true);
    expect(screen.indexOf('Kept: 4 questions in ~/arra/.arra/friend.jsonl.')).toBeGreaterThan(screen.indexOf('5 of 5: '));
    expect(screen).toContain('Your own 4 questions: 0 right.');
    expect(screen.split('I said that I have no note.')).toHaveLength(5); // every one of the four is named
  });

  test('asks next time for notes that have no question yet', async () => {
    const asked = new Set(kept().map(({ note }) => note));
    const { screen } = await friend('me', [1, 2, 3].map((n) => ({ after: `${n} of 3: `, type: '' })));
    expect(screen).toContain('3 notes of yours');
    expect([...screen.matchAll(/ of 3: (\S+),/g)].filter(([, note]) => asked.has(note!))).toEqual([]);
    expect(screen).toContain('No question was kept.');
  });

  test('only its owner can read the file, no pack holds it, and "arra again" leaves it as it is', async () => {
    const before = fs.readFileSync(file, 'utf8');
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    await here.arra(['remember', 'The cat is Miso.']);
    expect((await here.arra(['pack', here.root])).code).toBe(0);
    const packed = fs.readdirSync(here.home).find((name) => name.endsWith('.arra-notes'))!;
    const inside = Buffer.from(Bun.gunzipSync(fs.readFileSync(path.join(here.home, packed)))).toString();
    expect(inside).toContain('The cat is Miso.');
    expect(inside).not.toContain('nobody could answer');
    expect((await here.arra(['again'])).code).toBe(0);
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
  });

  test('at the prompt no question is taken for one to the arra; Ctrl-D ends only this, and what was said before it is kept', async () => {
    const { code, screen } = await friend('--prompt', [
      { after: 'prompt> ', type: 'friend me' }, { after: '1 of 3: ', type: 'who has the ladder' }, { after: '2 of 3: ', type: CTRL_D },
      { after: 'It gave 0.', type: 'the next line' }, { after: 'The prompt heard: the next line', type: 'bye' },
    ]);
    expect([...screen.matchAll(/The prompt heard: (.*)/g)].map(([, line]) => line)).toEqual(['friend me', 'the next line']);
    expect(kept().some(({ q }) => q === 'who has the ladder')).toBe(true);
    expect(screen).not.toContain('3 of 3: ');
    expect(code).toBe(0);
  });
});
