/** A power cut in the middle of `forget <folder>`: whatever is done already, the next question finds every note of it, and typed again it goes. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { notesIn } from '@tests/_support/own-index.ts';

const support = (name: string) => path.resolve(import.meta.dir, '../../_support', name), DAY = 24 * 60 * 60 * 1000;

for (const at of ['record', 'list']) {
  test(at, async () => {
    // Files of yesterday: of one that changed just now the last look keeps no stamp, and it would be read again anyway.
    const own = ownArra(`forget-killed-${at}`), old = { preload: support('no-change-time.ts') }, day = new Date(Date.now() - DAY);
    for (const name of ['well', 'pump']) fs.utimesSync(own.put(`notes/${name}.md`, `The ${name} is nine metres deep.\n`), day, day);
    await own.arra(['notes'], old);
    const { code } = await own.arra(['forget', 'notes'], { preload: support('kill-at.ts'), env: { KILL_AT: at, KILL_LOG: path.join(own.home, 'killed') } });
    expect(code).toBe(137);
    expect((await own.arra(['how', 'deep', 'is', 'the', 'well'], old)).out).toContain('The well is nine metres deep.');
    expect(notesIn(own)).toEqual(['pump.md', 'well.md']);
    expect((await own.arra(['forget', 'notes'], old)).out).toStartWith('~/notes is out: 2 notes less.');
    expect(notesIn(own)).toEqual([]);
  });
}
