/** A power cut while the index is made anew, at each point: the old index or the new one is there, whole, and every note is found. Leftovers are cleared up. */
import { afterAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { isProcessAlive } from '@/process-manager/processes.ts';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { dataDir, look, notesIn } from '@tests/_support/own-index.ts';

const embedder = madeUpEmbedder(), KILL = path.resolve(import.meta.dir, '../../_support/kill-at.ts');
afterAll(() => embedder.stop());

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
      const inPlace = () => fs.readdirSync(dataDir(own)), leftovers = () => inPlace().filter((name) => name.startsWith('new-'));

      const { code, out } = await own.arra(['again'], { preload: KILL, env: { KILL_AT: at, KILL_LOG: log } });
      expect([code, out]).toEqual([137, '']);
      if (fs.existsSync(log)) { // whoever was at work then ends too, though nobody waits for it any more
        const pid = Number(fs.readFileSync(log, 'utf8'));
        for (let n = 0; n < 60 && isProcessAlive(pid); n++) await Bun.sleep(50);
        expect(isProcessAlive(pid)).toBe(false);
      }
      expect(leftovers()).toHaveLength(left);

      expect(look(own, 'PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
      expect(notesIn(own).filter((name) => name === 'key.md' || name === 'crab.md')).toHaveLength(2);
      expect((await own.arra(['who', 'has', 'the', 'spare', 'key'])).out).toContain('The spare key is with Muai.');
      expect((await own.arra(['what', 'is', 'mum', 'allergic', 'to'])).out).toContain('แม่แพ้กุ้งกับปู');

      const again = await own.arra(['again']);
      expect(again.out).toStartWith('I read your files again and made a new index: 3 notes, 3 before, in ');
      expect(leftovers()).toEqual([]);
      expect(inPlace()).not.toContain('again.lock');
    }, 60_000);
  }

  test('stopped by a signal: it clears up behind itself, and says that nothing changed', async () => {
    const own = ownArra('stopped', { embedder: embedder.url });
    own.put('notes/key.md', 'The spare key is with Muai.\n');
    await own.arra(['notes']);
    const run = own.start(['again']);
    for (let n = 0; n < 200 && !fs.readdirSync(dataDir(own)).some((name) => name.startsWith('new-')); n++) await Bun.sleep(10);
    run.kill('SIGTERM');
    expect(await run.exited).toBe(1);
    expect(await new Response(run.stdout).text()).toBe('I changed nothing. You stopped me.\n');
    expect(fs.readdirSync(dataDir(own)).filter((name) => /^(?:new-|before$|again\.lock$)/.test(name))).toEqual([]);
    expect(notesIn(own)).toEqual(['key.md']);
  }, 60_000);
});
