/** A power cut while the index is made anew, at each point: the old index or the new one is there, whole, and finds every note. What it left is put aside. */
import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { isProcessAlive } from '@/process-manager/processes.ts';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { dataDir, goBack, look, notesIn } from '@tests/_support/own-index.ts';

const embedder = madeUpEmbedder(), KILL = path.resolve(import.meta.dir, '../../_support/kill-at.ts');
afterAll(() => embedder.stop());

const below = (own: OwnArra, form: string) => [...new Bun.Glob(form).scanSync({ cwd: dataDir(own), onlyFiles: false, absolute: true })];
const workspaces = (own: OwnArra) => below(own, 'new-*'), unfinished = (own: OwnArra) => below(own, 'before/*-unfinished');
/** The files themselves, wherever they lie now. */
const filesIn = (dirs: string[]) => dirs.flatMap((dir) => fs.readdirSync(dir).map((name) => `${name} ${fs.lstatSync(path.join(dir, name)).ino}`)).sort();

/** Whoever was at work when it was killed ends too, though nobody waits for it any more. Until then it still writes in the workspace. */
async function ended(log: string): Promise<void> {
  if (!fs.existsSync(log)) return;
  const pid = Number(fs.readFileSync(log, 'utf8'));
  for (let n = 0; n < 60 && isProcessAlive(pid); n++) await Bun.sleep(50);
  expect(isProcessAlive(pid)).toBe(false);
}

/** `left`: workspaces that lie there afterwards. */
const POINTS = [{ at: 'copying', left: 1 }, { at: 'reading', left: 1 }, { at: 'vectors', left: 1 }, { at: 'between', left: 0 }];

describe('killed', () => {
  for (const { at, left } of POINTS) {
    test(`${at}: every note is there and found, by words and by meaning`, async () => {
      const own = ownArra(`killed-${at}`, { embedder: embedder.url }), log = path.join(own.home, 'killed');
      own.put('notes/key.md', 'The spare key is with Muai.\n');
      own.put('notes/crab.md', 'แม่แพ้กุ้งกับปู\n');
      await own.arra(['notes']);
      await own.arra(['remember', 'The ladder is red.']);

      const { code, out } = await own.arra(['again'], { preload: KILL, env: { KILL_AT: at, KILL_LOG: log } });
      expect([code, out]).toEqual([137, '']);
      await ended(log);
      expect(workspaces(own)).toHaveLength(left);
      const files = filesIn(workspaces(own));

      expect(look(own, 'PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
      expect(notesIn(own).filter((name) => name === 'key.md' || name === 'crab.md')).toHaveLength(2);
      expect((await own.arra(['who', 'has', 'the', 'spare', 'key'])).out).toContain('The spare key is with Muai.');
      expect((await own.arra(['what', 'is', 'mum', 'allergic', 'to'])).out).toContain('แม่แพ้กุ้งกับปู');

      const again = await own.arra(['again']);
      expect(again.out).toStartWith('I read your files again and made a new index: 3 notes, 3 before, in ');
      expect(workspaces(own)).toEqual([]);
      expect(filesIn(unfinished(own))).toEqual(files); // all of it, moved and not deleted
      for (const one of unfinished(own)) expect(again.out).toContain(`What it left lies in ${one.replace(own.home, '~')}: nothing uses it.\n`);
    }, 60_000);
  }

  test('after a restart another program may have its number: nobody takes that one for a start-over at work', async () => {
    const own = ownArra('killed-restart');
    own.put('notes/key.md', 'The spare key is with Muai.\n');
    await own.arra(['notes']);
    await own.arra(['again'], { preload: KILL, env: { KILL_AT: 'reading', KILL_LOG: path.join(own.home, 'killed') } });
    await ended(path.join(own.home, 'killed'));
    fs.renameSync(workspaces(own)[0]!, path.join(dataDir(own), `new-${process.pid}`));
    expect((await own.arra(['again'])).out).toContain('A start-over before this one was ended half way. ');
    expect([workspaces(own).length, unfinished(own).length]).toEqual([0, 1]);
  }, 60_000);

  test('what it left is taken for nothing: no arra lives there, and it is no index of before', async () => {
    const own = ownArra('killed-taken', { embedder: embedder.url });
    own.put('notes/key.md', 'The spare key is with Muai.\n');
    await own.arra(['notes']);
    await own.arra(['again'], { preload: KILL, env: { KILL_AT: 'vectors', KILL_LOG: path.join(own.home, 'killed') } });
    const [workspace] = workspaces(own), inThere = { cwd: workspace! };
    expect(fs.readdirSync(workspace!)).toContain('oracle.db');
    expect((await own.arra(['remember', 'The ladder is red.'], inThere)).out).toStartWith('Kept.\n   ~/arra/told/');
    expect((await own.arra(['which', 'colour', 'has', 'the', 'ladder'], inThere)).out).toContain('The ladder is red.\n');

    const { out } = await goBack(own);
    expect(out).toStartWith('I changed nothing. There is no index of before to go back to.\nA start-over before this one was ended half way. ');
    expect(unfinished(own)).toHaveLength(1);
    expect((await own.arra(['again'])).code).toBe(0);
    expect((await goBack(own)).out).toContain(': 2 notes.\n'); // the whole one, not the unfinished one: that has 1
    expect(notesIn(own)).toHaveLength(2);
  }, 60_000);

  test('stopped by a signal: it clears up behind itself, and says that nothing changed', async () => {
    const own = ownArra('stopped', { embedder: embedder.url });
    own.put('notes/key.md', 'The spare key is with Muai.\n');
    await own.arra(['notes']);
    const run = own.start(['again']);
    for (let n = 0; n < 200 && !fs.readdirSync(dataDir(own)).some((name) => name.startsWith('new-')); n++) await Bun.sleep(10);
    run.kill('SIGTERM');
    expect(await run.exited).toBe(1);
    expect(await new Response(run.stdout).text()).toBe('I changed nothing. You stopped me.\n');
    expect(fs.readdirSync(dataDir(own)).filter((name) => /^(?:new-|before$)/.test(name))).toEqual([]);
    expect(notesIn(own)).toEqual(['key.md']);
  }, 60_000);
});
