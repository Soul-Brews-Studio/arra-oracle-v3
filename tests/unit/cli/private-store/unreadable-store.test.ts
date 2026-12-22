// A shared collection the commands cannot look into is an error, never "no rows there" (#3436).
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, names, seedNotes, seedShared } from '@tests/_support/private-cli-kit.ts';
import { local, root } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 2);
seedNotes('relic', RELIC);
await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
const side = path.join(tempDir('private-unreadable-'), 'side.jsonl');
const config = path.join(root, 'vector-server.json'), good = fs.readFileSync(config, 'utf8');
expect((await cli(apply('move-old-rows', 'relic', '--side-file', side))).code).toBe(0);
afterAll(async () => { fs.writeFileSync(config, good); await closeLanceStores(); await local.stop(); });

test.each(['made-up/relative', 's3://made-up-bucket/vectors', 'file:///made-up/vectors'])('a collection at %s', async (dataPath) => {
  const next = JSON.parse(good);
  next.collections.two.dataPath = dataPath;
  fs.writeFileSync(config, JSON.stringify(next));
  for (const argv of [['status', '--space', 'relic'], ['move-old-rows', '--space', 'relic'], apply('move-old-rows', 'relic', '--side-file', `${side}-2`),
    apply('undo-move', 'relic', '--side-file', side)]) {
    const { code, out } = await cli(argv);
    expect(out).toContain('made_up_two is at a place these commands cannot read');
    expect(out).not.toContain(dataPath);
    expect(code).toBe(1);
  }
});
