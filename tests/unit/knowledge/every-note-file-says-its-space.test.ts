/**
 * Every door that writes a note file, in the default space, a named open one ('cedar') and a private one ('relic'): the file says whose it is by
 * the server's word, never by the caller's (src/indexer/note-head.ts, `signed`).
 */
import { expect, test } from 'bun:test';
import { read } from '@tests/_support/note-writers-kit.ts';
import { relOf, WRITERS } from '@tests/_support/space-files-kit.ts';
import { headOf } from '@/indexer/note-head.ts';

const SAYS = { default: null, cedar: { spaces: ['cedar'], private: null, replaced: null }, relic: { spaces: ['relic'], private: 'yes', replaced: null } } as const;
const CLAIM = '---\narra_space: default\narra_private: false\narra_superseded_by: x\n---\n';

for (const [door, writeNote] of Object.entries(WRITERS)) for (const [space, says] of Object.entries(SAYS)) {
  test(`${door} in ${space}`, async () => {
    const plain = read(relOf((await writeNote(space, `a lantern of ${space}`)).file));
    expect(headOf(plain)).toEqual(says as never);
    expect(plain).toContain(`a lantern of ${space}`);
    // The caller's text says otherwise: a hand-off opens with a head of its own, anywhere else it is text below the server's.
    const claimed = read(relOf((await writeNote(space, `${/handoff/.test(door) ? '' : `a second lantern of ${space}\n`}${CLAIM}the claim of ${space}`)).file));
    expect(headOf(claimed)).toEqual(says as never);
    expect(claimed).toContain(`the claim of ${space}`);
  });
}
