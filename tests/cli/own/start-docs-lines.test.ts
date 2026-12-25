/** What README.md and docs/OWN-ARRA.md give to type works as it stands there, and what they say about ~/arra is so. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';

const page = fs.readFileSync('docs/OWN-ARRA.md', 'utf8');
/** The lines of the first block of this kind after a heading. */
const block = (text: string, heading: string, kind = 'bash') => text.slice(text.indexOf(heading)).split(`\`\`\`${kind}\n`)[1]!.split('\n```')[0]!.split('\n');
const withNotes = (name: string): OwnArra => {
  const here = ownArra(name);
  here.put('notes/2026-03-05.md', 'The spare key is with Auntie Muai.\n');
  return here;
};

test('the first screen of the README', async () => {
  const here = withNotes('readme'), [install, ...lines] = block(fs.readFileSync('README.md', 'utf8'), '# Arra Oracle V3');
  expect(install).toStartWith('bun add -g github:Soul-Brews-Studio/arra-oracle-v3#');
  const said = [];
  for (const line of lines) said.push(await here.type(line));
  expect(said.map(({ code, err }) => [code, err])).toEqual([[0, ''], [0, ''], [0, '']]);
  expect(said[1]!.out).toStartWith('The spare key is with Auntie Muai.\n   ~/notes/2026-03-05.md');
  expect(fs.readdirSync(path.join(here.root, 'told'))).toHaveLength(1);
}, 30_000);

test('everything lies where the page says', async () => {
  const here = withNotes('docs-places'), there = ownArra('docs-places-there');
  for (const line of ['arra ~/notes', 'arra remember "The well is dry."', 'arra forget that', 'arra remember "The well is full."', 'arra again', 'arra pack ~/notes']) {
    expect([line, (await here.type(line)).code]).toEqual([line, 0]);
  }
  const pack = fs.readdirSync(here.home).find((name) => name.endsWith('.arra-notes'))!;
  expect(pack).toMatch(/^notes-from-[a-z0-9-]+-\d{4}-\d\d-\d\d\.arra-notes$/);
  fs.copyFileSync(path.join(here.home, pack), path.join(there.home, pack));
  expect((await there.type(`arra ~/${pack}`)).code).toBe(0);
  const places = [here, there].flatMap(({ root }) => fs.readdirSync(root, { recursive: true }).map(String));
  for (const place of ['told/', 'from-[a-z0-9-]+/', '\\.arra/arra\\.json$', '\\.arra/put-aside/[0-9-]+/', '\\.arra/before/[0-9.-]+/']) {
    expect(places.filter((name) => new RegExp(`^${place}`).test(name))).not.toEqual([]);
  }
  await here.type(`mkdir opened && tar -xzf ${pack} -C opened`); // nobody needs arra for that
  expect(fs.readFileSync(path.join(here.home, 'opened/2026-03-05.md'), 'utf8')).toBe('The spare key is with Auntie Muai.\n');
  expect(JSON.parse(fs.readFileSync(path.join(here.home, 'opened/arra-notes.json'), 'utf8')).notes).toHaveLength(1);
}, 60_000);

test('taken away it knows nothing, nothing else is left of it, and moved back it knows everything', async () => {
  const here = withNotes('docs-away'), away = block(page, '## To take it away again')[0]!;
  const things = () => fs.readdirSync(here.home).filter((name) => !['.refused', 'Library'].includes(name)).sort(); // Library: the cache of Bun
  await here.type('arra ~/notes');
  await here.type('arra remember "The well is dry."');
  expect((await here.type(away)).code).toBe(0);
  expect(things()).toEqual(['arra-away', 'notes']);
  expect((await here.arra(['how is the well'])).out).toContain('I know nothing yet.');
  await here.type('mv ~/arra-away ~/arra');
  expect((await here.arra(['how is the well'])).out).toStartWith('The well is dry.');
}, 30_000);
