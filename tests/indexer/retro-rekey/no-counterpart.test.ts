import { afterAll, expect, test } from 'bun:test';
import { BODY, marks, newId, oldId, ONE, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';

const TWO_SECTIONS = `${BODY('first')}\n## Second part\nThe second section of the same note, long enough to be kept by the retro parser.\n`;

test('an old row with no counterpart points at the first new chunk of its section, else of the file', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  seedOld(sb, { id: oldId(1, 5) }); // section 1 has one chunk now: chunk 5 is gone
  seedOld(sb, { id: oldId(7) });    // section 7 is gone from the file
  sb.write(sb.vaults, ONE, TWO_SECTIONS);
  await sb.index(sb.vaults, { append: true });

  const m = marks(sb);
  expect(m[newId('one', 1)]).toBeDefined();
  expect(m[oldId(1, 5)].superseded_by).toBe(newId('one', 1)); // its own section, not the file's first
  expect(m[oldId(7)].superseded_by).toBe(newId('one', 0));    // no such section: the file's first chunk
}, 60_000);
