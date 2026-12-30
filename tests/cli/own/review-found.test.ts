/** What a review by others found: each of these was wrong once. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { meant } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder();
afterAll(() => embedder.stop());

test('many folders named at one moment, in as many windows: each that was read is in the list', async () => {
  const here = ownArra('many-windows'), names = Array.from({ length: 12 }, (_, n) => `f${n}`);
  await here.arra(['remember', 'The well is dry.']);
  for (const name of names) here.put(`${name}/a.md`, `Folder ${name} is about boats.\n`);
  const said = await Promise.all(names.map((name) => here.arra([`~/${name}`])));
  const { folders } = JSON.parse(fs.readFileSync(path.join(here.root, '.arra/arra.json'), 'utf8')) as { folders: string[] };
  expect(folders.sort()).toEqual([here.root, ...names.map((name) => path.join(here.home, name))].sort());
  expect(said.map(({ code }) => code)).toEqual(names.map(() => 0));
}, 60_000);

test('the vectors of what is forgotten go with it: they hold its text', async () => {
  const here = ownArra('forget-vectors', { embedder: embedder.url });
  here.put('notes/boat.md', 'The boat is green.\n');
  await here.arra(['~/notes']);
  await here.arra(['remember', 'The spare key is with Auntie Muai.']);
  expect((await meant(here.root)).join('\n')).toContain('Auntie Muai');
  await here.arra(['forget', 'that']);
  expect((await meant(here.root)).join('\n')).not.toContain('Auntie Muai');
  expect((await meant(here.root)).join('\n')).toContain('The boat is green.');
  await here.arra(['forget', '~/notes']);
  expect(await meant(here.root)).toEqual([]);
}, 30_000);

test('~/arra/told is a link: nothing is kept where it would never be found, and the words are given back', async () => {
  const here = ownArra('told-link');
  await here.arra(['remember', 'The well is dry.']);
  fs.renameSync(path.join(here.root, 'told'), path.join(here.home, 'vault'));
  fs.symlinkSync(path.join(here.home, 'vault'), path.join(here.root, 'told'));
  const { code, out } = await here.arra(['remember', 'The boat is red.']);
  expect(out).toStartWith('I could NOT keep that. ~/arra/told is a link');
  expect([code, out.includes('\n\nThe boat is red.'), fs.readdirSync(path.join(here.home, 'vault')).length]).toEqual([1, true, 1]);
});

test('nobody else looks into the index, also where ~/arra was there and empty', async () => {
  const here = ownArra('rights');
  fs.mkdirSync(here.root, { mode: 0o755 });
  await here.arra(['remember', 'The well is dry.']);
  for (const name of ['.arra', 'told']) expect([name, fs.statSync(path.join(here.root, name)).mode & 0o777]).toEqual([name, 0o700]);
});

test('a line to type stands without anything after it that is not to be typed', async () => {
  const here = ownArra('line-to-type');
  await here.arra(['remember', 'The well is dry.']);
  fs.chmodSync(path.join(here.root, '.arra/oracle.db'), 0o400);
  const { out } = await here.arra(['remember', 'The pump is behind the shed.']);
  expect(out).toMatch(/I do not find it yet\. .*To let me: chmod -R u\+rwX ~\/arra\n$/);
});
