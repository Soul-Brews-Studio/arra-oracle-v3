// A private space's files stay its own, whatever tool wrote them: each writer writes a short and a long note in each of
// two private spaces, then every reader looks for it as default, Everything, the other spaces and with no space at all, before
// and after index runs.
import { beforeAll, describe, expect, test } from 'bun:test';
import path from 'node:path';
import { exists, repoRoot } from '@tests/_support/note-writers-kit.ts';
import { longText, reindex } from '@tests/_support/space-notes-kit.ts';
import { READERS, WRITERS, leaked, sharedFiles } from '@tests/_support/space-files-kit.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper';
type Note = { word: string; file: string; id?: string; space: string };
const written = new Map<string, Note>();
const TEXTS: Record<string, (word: string) => string> = { short: (word) => `${word} opens the made up gate`, long: longText };
const names = ['relic', 'vesper'].flatMap((space) => Object.keys(TEXTS).flatMap((length) => Object.keys(WRITERS).map((writer) => ({ space, length, writer, name: `${writer}, ${length}, ${space}` }))));
beforeAll(async () => {
  for (const [i, { space, length, writer, name }] of names.entries()) {
    const word = `quillword${String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))}x`; // the x: the index treats word endings as one word
    const out = await WRITERS[writer]!(space, TEXTS[length]!(word));
    written.set(name, { word, space, file: path.isAbsolute(out.file) ? path.relative(repoRoot, out.file) : out.file, id: out.id });
  }
});

for (const { name, space } of names) {
  describe(name, () => {
    test('writes to the space\'s own folder, under a name with no word of the note', () => {
      const { word, file } = written.get(name)!;
      expect(file).toStartWith(`ψ/tenants/${space}/`);
      expect(path.basename(file)).toMatch(/^\d{4}-\d{2}-\d{2}_(\d{2}-\d{2}_)?[0-9a-f]{8}\.md$/);
      expect(exists(file)).toBe(true);
      expect(sharedFiles().filter((shared) => shared.includes(word))).toEqual([]);
    });
    test('its own space reads it', async () => {
      const { word, file } = written.get(name)!;
      expect(await READERS['oracle_read by path']!(space, file)).toContain(word);
      expect(await READERS['GET /api/file']!(space, file)).toContain(word);
    });
  });
}

for (const when of ['before an index run', 'after an index run']) {
  describe(when, () => {
    if (when === 'after an index run') beforeAll(async () => { for (const space of [undefined, 'cedar', 'relic', 'vesper']) await reindex(space); });
    for (const who of ['default', '*', 'cedar', undefined, 'relic', 'vesper']) {
      for (const reader of Object.keys(READERS)) {
        test(`${reader} as ${who ?? 'no space'} shows none of it`, async () => {
          for (const { word, file, space } of written.values()) {
            if (space === who) continue;
            const answer = await READERS[reader]!(who, file);
            expect(answer).not.toContain(word);
            expect(answer).not.toContain(path.basename(file));
          }
        });
      }
    }
    test('no other space has a row with its text', () => {
      for (const { word, space } of written.values()) expect(leaked(word, space)).toEqual([]);
    });
  });
}

test('the private folder tells git to leave it out', () => expect(exists('ψ/tenants/relic/.gitignore')).toBe(true));
test('both inboxes of the space list its handoffs', async () => {
  for (const reader of ['oracle_inbox', 'GET /api/inbox']) {
    const answer = await READERS[reader]!('relic', '');
    for (const name of ['oracle_handoff', 'POST /api/handoff']) for (const length of Object.keys(TEXTS)) expect(answer).toContain(written.get(`${name}, ${length}, relic`)!.word);
  }
});
