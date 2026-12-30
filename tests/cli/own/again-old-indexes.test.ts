/** Every start-over puts an index aside and none is ever deleted. Once there are more than three it is said how many there are and how much room they take. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { dataDir, notesIn } from '@tests/_support/own-index.ts';

test('the fourth index of before is the first one that is spoken of, and all four are still whole', async () => {
  const own = ownArra('old-ones'), before = path.join(dataDir(own), 'before');
  for (let n = 1; n <= 4; n++) {
    own.put(`notes/duck${n}.md`, `Duck ${n} lays eggs.\n`);
    if (n === 1) await own.arra(['notes']); else await own.arra([]);
    const { out } = await own.arra(['again']), files = [...new Bun.Glob('*/*').scanSync(before)].map((file) => fs.statSync(path.join(before, file)).size);
    const all = `${n} indexes of before lie in ~/arra/.arra/before, ${Math.ceil(files.reduce((sum, size) => sum + size) / 1024 / 1024)} MB together.`;
    if (n > 3) expect(out).toEndWith(`${all} I never delete one. To move the older ones to the Trash: arra again --tidy\n`); else expect(out).not.toContain('indexes of before');
  }
  expect(fs.readdirSync(before).sort().map((name) => notesIn(own, path.join(before, name, 'oracle.db')).length)).toEqual([1, 2, 3, 4]);
});
