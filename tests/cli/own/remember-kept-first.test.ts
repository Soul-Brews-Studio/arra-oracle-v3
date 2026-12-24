/** Whatever is wrong with the index: what was told is a file, that is said first, and one line says what is wrong and what to type. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { damage, indexFile, whileOpen } from '@tests/_support/own-index.ts';

async function withNotes(name: string): Promise<OwnArra> {
  const own = ownArra(name);
  own.put('notes/key.md', 'The spare key is with Auntie Muai.\n');
  await own.arra(['notes']);
  return own;
}
const told = (own: OwnArra) => fs.readdirSync(path.join(own.root, 'told')).map((name) => fs.readFileSync(path.join(own.root, 'told', name), 'utf8').trim());
const KEPT = /^Kept\.\n {3}~\/arra\/told\/\d{4}-\d\d-\d\d_the-goose-is-called-berta\.md\n/, GOOSE = 'The goose is called Berta.';

describe('what is told is kept first', () => {
  test('a damaged index: kept, and `arra again` finds it', async () => {
    const own = await withNotes('kept-damaged');
    damage(own);
    const { code, out, err } = await own.arra(['remember', GOOSE]);
    expect(out).toMatch(KEPT);
    expect(out).toContain('(I do not find it yet. My index is damaged. Your notes are files and are not touched. To make it anew: arra again)');
    expect([code, err]).toEqual([0, '']);
    expect(told(own)).toEqual([GOOSE]);
    expect((await own.type('arra again')).code).toBe(0);
    expect((await own.arra(['what', 'is', 'the', 'goose', 'called'])).out).toStartWith(GOOSE);
  });

  test('an index that another program has for itself is not called damaged, and the note is read at the next question', async () => {
    const own = await withNotes('kept-held');
    const { code, out } = await whileOpen(own, () => own.arra(['remember', GOOSE]), { alone: true });
    expect(out).toMatch(KEPT);
    expect(out).toContain('(I do not find it yet. Another program has my index for itself just now. I read it at your next question.)');
    expect(out).not.toContain('damaged');
    expect(code).toBe(0);
    expect((await own.arra(['what', 'is', 'the', 'goose', 'called'])).out).toContain(GOOSE);
  }, 30_000);

  test('an index that may not be written: the line to type lets me write again', async () => {
    const own = await withNotes('kept-closed');
    fs.chmodSync(indexFile(own), 0o444);
    const { code, out } = await own.arra(['remember', GOOSE]);
    expect(out).toMatch(KEPT);
    const [, line] = /To let me: (.+)\)\n$/.exec(out) ?? [];
    expect(line).toBe('chmod -R u+rwX ~/arra');
    expect(code).toBe(0);
    expect((await own.type(line!)).code).toBe(0);
    expect((await own.arra(['what', 'is', 'the', 'goose', 'called'])).out).toContain(GOOSE);
  });

  test('a private space that this shell does not name: kept, and nothing is opened', async () => {
    const own = await withNotes('kept-private');
    fs.mkdirSync(path.join(own.root, 'ψ/tenants/hers'), { recursive: true });
    fs.writeFileSync(path.join(own.root, 'ψ/tenants/hers/.gitignore'), '*\n');
    const { code, out } = await own.arra(['remember', GOOSE]);
    expect(out).toMatch(KEPT);
    expect(out).toContain('Some of my notes belong to a private space, and this shell does not say which spaces are private. Nothing was opened.');
    expect(code).toBe(0);
    expect((await own.arra(['what is the goose called'], { env: { ORACLE_PRIVATE_SPACES: 'hers' } })).out).toContain(GOOSE);
  });
});
