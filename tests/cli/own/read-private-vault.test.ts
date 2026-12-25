/**
 * The ψ of a project may be a link into a vault that lies elsewhere. Which spaces are private stands in the vault's own ψ: a shell that does not say it
 * gets no note of such a space's project, whether it is read or packed, from above or typed alone. The other projects of that vault are read.
 */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known, wordsIn } from '@tests/_support/notes-on-disk.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';

const PLANTED = ['hides the gold', 'gold-of-the', 'pays the crew', 'crew-of'], KEEPERS = 'Code/github.com/keeper/boats', SILENT = { env: {} };
function plant(name: string): OwnArra {
  const here = ownArra(name);
  here.put('vault/ψ/tenants/keeper/.gitignore', '*\n');
  here.put('vault/github.com/keeper/boats/ψ/gold-of-the-harbour.md', 'The keeper hides the gold.\n');
  here.put('vault/github.com/boats/ferry/ψ/engine.md', 'The ferry engine needs oil every May.\n');
  here.put(`${KEEPERS}/crew-of-the-ship.md`, 'The keeper pays the crew.\n');
  for (const project of ['keeper/boats', 'boats/ferry']) {
    here.put(`Code/github.com/${project}/.git/HEAD`, 'ref\n');
    fs.symlinkSync(path.join(here.home, `vault/github.com/${project}/ψ`), path.join(here.home, `Code/github.com/${project}/ψ`));
  }
  return here;
}
const packs = (here: OwnArra) => fs.readdirSync(here.home).filter((name) => name.endsWith('.arra-notes')).map((name) => path.join(here.home, name));
const leaked = (here: OwnArra) => [here.root, ...packs(here)].flatMap((place) => wordsIn(place, PLANTED));

test('from above: only the notes of the other project', async () => {
  const here = plant('vault-above');
  expect((await here.arra(['pack', 'Code'], SILENT)).out).toContain('1 note of ~/Code');
  await here.arra(['Code'], SILENT);
  expect(Object.keys(known(here.root))).toEqual(['mine/Code/github.com/boats/ferry/ψ/engine.md']);
  expect(leaked(here)).toEqual([]);
});

test('typed alone: it is not opened, and that is said', async () => {
  const here = plant('vault-alone');
  for (const place of [KEEPERS, `${KEEPERS}/ψ`, 'vault/github.com/keeper/boats']) {
    const { out, code } = await here.arra([place], SILENT);
    expect(out).toContain(`I may not open ~/${place}. Nothing was read.`);
    expect(out).toContain('(opened when ORACLE_PRIVATE_SPACES names those)');
    expect(code).toBe(1);
    expect((await here.arra(['pack', place], SILENT)).out).toContain('There is no note in');
  }
  expect(known(here.root)).toEqual({});
  expect(leaked(here)).toEqual([]);
});
