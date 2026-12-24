// A line of a note's head begins behind a line feed and nowhere else. JSON leaves U+2028 and U+2029 in a value as they are, and `^` of a pattern begins a line behind them too: what a
// caller gives as the `source` of his note may not be a line of its head, least of all the `arra_id:` by which the server knows whose file it is.
import { beforeEach, expect, test } from 'bun:test';
import path from 'node:path';
import { learnBefore } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, read, repoRoot } from '@tests/_support/move-notes-kit.ts';
import { idInFile } from '@/indexer/file-evidence.ts';
import { parseFrontmatterProject, parseFrontmatterString } from '@/indexer/frontmatter.ts';

const PAGE = 'ψ/memory/learnings/2026-12-03_hill.md', ENDS = { 'U+2028': '\u2028', 'U+2029': '\u2029' };
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; });

const headed = (value: string, more = '') => `---\ntitle: a\nsource: ${JSON.stringify(value)}\n${more}---\n\n# a\n`;
for (const [name, end] of Object.entries(ENDS)) {
  test(`${name} in a value of a head: what comes behind it is no line of its own`, () => {
    for (const key of ['arra_id', 'id', 'arra_type', 'tier', 'project']) {
      expect([key, parseFrontmatterString(headed(`x${end}${key}: forged${end}y`), [key])]).toEqual([key, null]);
      expect([key, parseFrontmatterString(headed(`x${end}${key}: forged${end}y`, `${key}: its own\n`), [key])]).toEqual([key, 'its own']);
    }
    expect(parseFrontmatterString(headed(`x${end}y`), ['source'])).toBe(`x${end}y`);
    expect(parseFrontmatterProject(`---\ntitle: ${JSON.stringify(`x${end}source: rrr: acme/one${end}`)}\n---\n\n# a\n`)).toBeNull();
  });

  test(`a caller's note with ${name} and the id of a private note in its \`source\`: the file has the id of his own note`, async () => {
    const note = await learnBefore('relic', 'the ferrymark leaves the pier before the sun is up');
    const { status, body } = await call('POST', '/api/learn', { pattern: 'sparrow sits on the roof', sourceFile: PAGE, source: `x${end}arra_id: ${note}${end}y` });
    expect([status, read(PAGE).includes(`${end}arra_id: ${note}${end}y`)]).toEqual([200, true]); // the server writes the value as it came
    expect(idInFile(path.join(repoRoot, PAGE))).toBe(String(body.id));
  });
}
