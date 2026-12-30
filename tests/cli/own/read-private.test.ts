/**
 * A private space's notes stay closed for an own arra: not read and not packed, neither their words nor their names, whichever folder is typed, whether the
 * shell names the private spaces or not, and also when it did once and does not any more.
 */
import { Database } from 'bun:sqlite';
import { beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known, linesBelow, stateOf, wordsIn } from '@tests/_support/notes-on-disk.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';

/** Words and names that may be nowhere. */
const PLANTED = ['dreams of whales', 'whale-diary', 'hides the gold', 'gold-of-the', 'has a black cat', 'cat-of-the', 'pays the crew', 'crew-of', 'keeper/'];
const NAMED = { env: { ORACLE_PRIVATE_SPACES: 'keeper' } }, SILENT = { env: {} };
const MAY_HOLD = 'that may hold notes of a private space', OPENED = '(opened when ORACLE_PRIVATE_SPACES names those)';

/** `proj`: notes of its own, and three kinds of the private space `keeper`: in its folder, in a project of its name, and one that says so in its head. */
function plant(here: OwnArra): void {
  here.put('proj/plan.md', 'The boat race is on Friday.\n');
  here.put('proj/ψ/memory/team.md', 'The team meets on Tuesdays.\n');
  here.put('proj/ψ/tenants/keeper/.gitignore', '*\n');
  here.put('proj/ψ/tenants/keeper/whale-diary.md', 'The keeper dreams of whales.\n');
  here.put('proj/code/github.com/keeper/boats/ψ/gold-of-the-harbour.md', 'The keeper hides the gold.\n');
  here.put('proj/code/github.com/keeper/boats/crew-of-the-ship.md', 'The keeper pays the crew.\n');
  here.put('proj/cat-of-the-house.md', '---\narra_space: keeper\narra_private: true\n---\nThe keeper has a black cat.\n');
}
const packs = (here: OwnArra) => fs.readdirSync(here.home).filter((name) => name.endsWith('.arra-notes')).map((name) => path.join(here.home, name));
/** What of it stands in the folder of the arra, its index and all, or in a pack. */
const leaked = (here: OwnArra) => [here.root, ...packs(here)].flatMap((place) => wordsIn(place, PLANTED));

describe('a shell that does not say which spaces are private', () => {
  const here = ownArra('private-silent');
  beforeAll(() => plant(here));

  test('a ψ that has a private space in it is not opened, and that is said', async () => {
    const before = stateOf(path.join(here.home, 'proj')), { out } = await here.arra(['proj'], SILENT);
    expect(out).toContain('Read ~/proj: 1 note.');
    expect(linesBelow(out, 'Not read:')).toContain(`1 folder ${MAY_HOLD}: ψ ${OPENED}`);
    expect(leaked(here)).toEqual([]);
    expect(stateOf(path.join(here.home, 'proj'))).toEqual(before);
  });

  test('nor is it when a part of it is typed, or a folder above it', async () => {
    for (const place of ['proj/ψ', 'proj/ψ/memory', 'proj/ψ/tenants', 'proj/ψ/tenants/keeper', '.']) await here.arra([path.join(here.home, place)], SILENT);
    expect(Object.keys(known(here.root))).toEqual(['mine/proj/plan.md']);
    expect(leaked(here)).toEqual([]);
  });

  test('nor when a part of it is the first thing that is typed, or packed: nobody can tell whose the notes in it are', async () => {
    const typed = ownArra('private-typed');
    plant(typed);
    for (const place of ['proj/ψ/memory', 'proj/ψ']) {
      const { out, code } = await typed.arra([place], SILENT);
      expect(out).toContain(`I may not open ~/${place}. Nothing was read.\nNot read:\n   1 folder ${MAY_HOLD}`);
      expect(code).toBe(1);
      expect((await typed.arra(['pack', place], SILENT)).out).toContain(`There is no note in ~/${place} that can be packed.`);
    }
    expect(known(typed.root)).toEqual({});
    expect(packs(typed)).toEqual([]);
  });

  test('it does not go into a pack', async () => {
    for (const place of ['proj', 'proj/ψ', 'proj/ψ/memory', 'proj/ψ/tenants/keeper', '.']) await here.arra(['pack', path.join(here.home, place)], SILENT);
    expect(packs(here)).not.toHaveLength(0);
    expect(leaked(here)).toEqual([]);
  });

  test('one that comes later into a folder that is read stays closed too', async () => {
    here.put('later/note.md', 'The pharmacy closes at five.\n');
    await here.arra(['later'], SILENT);
    here.put('later/ψ/tenants/keeper/.gitignore', '*\n');
    here.put('later/ψ/tenants/keeper/whale-diary.md', 'The keeper dreams of whales.\n');
    here.put('later/ψ/memory/other.md', 'Another note.\n');
    expect((await here.arra(['pharmacy'], SILENT)).out).toContain(`1 folder ${MAY_HOLD}: later/ψ ${OPENED}`);
    expect(leaked(here)).toEqual([]);
  });
});

describe('a shell that names the private spaces', () => {
  const here = ownArra('private-named');
  beforeAll(() => plant(here));

  test('the ψ is read, the notes of that space are not', async () => {
    const { out } = await here.arra(['proj'], NAMED);
    expect(Object.keys(known(here.root)).sort()).toEqual(['mine/proj/plan.md', 'mine/proj/ψ/memory/team.md']);
    expect(linesBelow(out, 'Not read:')).toEqual(['3 notes or folders that are private or of another space']);
    expect(leaked(here)).toEqual([]);
  });

  test('a note that says later that it is private is not known any more, and no copy of it is kept', async () => {
    here.put('proj/plan.md', '---\narra_space: keeper\narra_private: true\n---\nThe boat race is on Friday.\n');
    expect((await here.arra(['boat', 'race'], NAMED)).out).toContain('(Not read in ~/proj: 1 note or folder that is private or of another space)');
    expect(Object.keys(known(here.root))).toEqual(['mine/proj/ψ/memory/team.md']);
    expect(fs.existsSync(path.join(here.root, '.arra/put-aside'))).toBe(false);
    here.put('proj/plan.md', 'The boat race is on Friday.\n');
    await here.arra(['boat', 'race'], NAMED);
    expect(Object.keys(known(here.root)).sort()).toEqual(['mine/proj/plan.md', 'mine/proj/ψ/memory/team.md']);
  });

  test('its own folder is refused when it is typed, and so is a project of its name', async () => {
    for (const place of ['proj/ψ/tenants/keeper', 'proj/code/github.com/keeper/boats', 'proj/code/github.com/keeper/boats/ψ']) {
      const { out, code } = await here.arra([place], NAMED);
      expect(out).toContain('belongs to another space. Its notes stay there: nothing was read.');
      expect(code).toBe(1);
    }
    expect(leaked(here)).toEqual([]);
  });

  test('a pack holds the others only, and its list does not say that there are private ones', async () => {
    const { out } = await here.arra(['pack', 'proj'], NAMED);
    expect(out).toContain('2 notes of ~/proj');
    expect(linesBelow(out, 'Stays here:')).toEqual(['3 notes or folders that are private or of another space']);
    expect(leaked(here)).toEqual([]);
    expect(wordsIn(packs(here)[0]!, ['private'])).toEqual([]);
  });

  test('later a shell does not name them: what may be theirs is not opened then, new notes neither', async () => {
    here.put('proj/code/github.com/keeper/boats/ψ/gold-of-the-ship.md', 'The keeper hides the gold again.\n');
    expect((await here.arra(['boat', 'race'], SILENT)).out).toContain(`folders ${MAY_HOLD}, like`);
    await here.arra(['proj'], SILENT);
    await here.arra([], SILENT);
    expect(leaked(here)).toEqual([]);
  });

  test('the person is answered all the same, there and after starting over: nothing of that space is in here', async () => {
    expect((await here.arra(['when do they meet: team tuesdays'], SILENT)).out).toContain('The team meets on Tuesdays.');
    expect((await here.arra(['again'], SILENT)).code).toBe(0);
    expect(Object.keys(known(here.root)).sort()).toEqual(['mine/proj/plan.md', 'mine/proj/ψ/memory/team.md']);
    expect(leaked(here)).toEqual([]);
  });

  test('what another space wrote in here closes it for a shell that does not name the same ones', async () => {
    const index = new Database(path.join(here.root, '.arra/oracle.db'));
    index.exec("INSERT INTO trace_log (trace_id, query, tenant_id, created_at, updated_at) VALUES ('t1', 'where is the gold', 'keeper', 1, 1)");
    index.close();
    const { err, code } = await here.arra(['boat', 'race'], SILENT);
    expect(err).toStartWith('Some of my notes belong to a private space, and this shell does not say which spaces are private. Nothing was opened.');
    expect(code).toBe(1);
    expect((await here.arra(['boat', 'race'], NAMED)).out).toContain('The boat race is on Friday.');
  });
});
