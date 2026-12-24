// After the move an old copy of a private file comes back into the shared folder, from a vault repo or a backup. No row and no
// trace names it there any more; the journal of the move does. Nobody else reads it, and no index run stores it.
import { beforeEach, expect, test } from 'bun:test';
import path from 'node:path';
import { found, longText, reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, exists, move, oldNote, oldTrace, read, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';
import { READERS } from '@tests/_support/space-files-kit.ts';
import { movedToOthers } from '@/indexer/moved-files.ts';

beforeEach(clear);
const readers = ['oracle_read by path', 'GET /api/file', 'POST /api/indexer/scan'];
const TRACE = 'ψ/memory/learnings/2026-12-05_trace-fernbackx.md';
const TEXTS = { short: 'fernbackx opens the gate', long: longText('fernbackx') };

async function nobodySees(file: string) {
  for (const who of [undefined, 'default', '*', 'cedar']) for (const reader of readers) expect(await READERS[reader]!(who, file)).not.toContain('fernbackx');
  for (const space of [undefined, 'cedar']) await reindex(space);
  for (const space of ['default', 'cedar']) expect(found('fernbackx', space)).toEqual([]);
  expect(exists(file)).toBe(true); // hidden, never removed
}

for (const [size, text] of Object.entries(TEXTS)) {
  test(`the old ${size} trace file is back under its old name`, async () => {
    oldTrace('wrote', 'relic', [TRACE], { writes: TRACE, text });
    const old = read(TRACE);
    move();
    write(TRACE, old);
    await nobodySees(TRACE);
  });

  test(`it is back under another name, ${size}, with the project line of a vault sync`, async () => {
    oldTrace('wrote', 'relic', [TRACE], { writes: TRACE, text });
    const old = read(TRACE), other = 'ψ/memory/learnings/2026-12-05_copy.md';
    move();
    write(other, old.replace(/\n---\n/, '\nproject: github.com/acme/only\n---\n'));
    await nobodySees(other);
  });

  test(`it is back edited, ${size}`, async () => {
    oldTrace('wrote', 'relic', [TRACE], { writes: TRACE, text });
    const old = read(TRACE);
    move();
    write(TRACE, `${old}\none more line\n`);
    await nobodySees(TRACE);
  });
}

test('a note that a tool of default writes under the old name later is its own', async () => {
  const file = oldNote('learning_2026-12-06_gate', '# Gate\n\nfernbackx');
  move();
  seed({ id: 'learning_2026-12-06_gate-two', sourceFile: file, createdBy: 'oracle_learn', content: '# Gate\n\nopenwordx', file: true });
  for (const reader of readers.slice(0, 2)) expect(await READERS[reader]!('default', file)).toContain('openwordx');
});

test('a name in a vault repo is no name here, a torn line is nothing, and the owner is not another space', () => {
  const line = (entry: object) => JSON.stringify(entry);
  write('ψ/tenants/relic/.moved-files.jsonl', [line({ from: 'a.md', to: 'x', sha256: '1' }), line({ from: 'b.md', to: 'y', sha256: '2', base: '/vault' }), line({ done: 'x' }), '{"from":"c.md'].join('\n'));
  const moved = movedToOthers(path.resolve(repoRoot), 'default');
  expect([[...moved.names], [...moved.bytes]]).toEqual([['a.md'], ['1', '2']]);
  expect(movedToOthers(repoRoot, 'relic').names.size).toBe(0);
});
