// Off by default (#3436): a private space that is not listed, and any space without the settings, answers as before.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ask, ENV, folderOf, learn, local, root, stored, todo } from '@tests/_support/private-live-kit.ts';

afterAll(local.stop);
beforeEach(() => { local.asked.length = 0; process.env.ORACLE_PRIVATE_VECTOR_SPACES = ENV.ORACLE_PRIVATE_VECTOR_SPACES; });
const KEYWORD_ONLY = async (space: string, q: string) => {
  const { body } = await ask(space, 'GET', `/api/search?q=${q}`);
  expect(body.vectorAvailable).toBe(false);
  expect(body.warning).toContain('keyword results only');
  expect(body.results.map((hit: { source: string }) => hit.source)).toEqual(['fts']);
};

test('nothing listed: no folder, no list, no call to the embedder', async () => {
  delete process.env.ORACLE_PRIVATE_VECTOR_SPACES;
  await learn('relic', 'A made-up note about amber');
  await KEYWORD_ONLY('relic', 'amber');
  expect([todo(), local.asked, fs.existsSync(path.join(root, 'private-vectors'))]).toEqual([[], [], false]);
});

test('a private space that is not listed stays keyword-only beside one that is', async () => {
  await learn('birch', 'A made-up note about birds');
  await KEYWORD_ONLY('birch', 'birds');
  expect([todo(), local.asked, fs.existsSync(folderOf('birch'))]).toEqual([[], [], false]);
});

test('a listed space that is not private is not switched on', async () => {
  process.env.ORACLE_PRIVATE_VECTOR_SPACES = 'default,acme';
  const { insertDoc } = await import('@tests/_support/private-live-notes.ts');
  insertDoc('acme-note', 'acme', 'made-up amber');
  expect([todo(), local.asked]).toEqual([[], []]);
});

test('switched off for a while: one row per note however often it changes, and it catches up when it is on again', async () => {
  const id = await learn('relic', 'A made-up note about cloud');
  expect((await stored('relic')).map((row) => row.id)).toEqual([id]);
  delete process.env.ORACLE_PRIVATE_VECTOR_SPACES;
  local.asked.length = 0;
  for (const word of ['one', 'two', 'three']) await ask('relic', 'PUT', `/api/learn/${id}`, { pattern: `A made-up note about ${word}` });
  expect(todo()).toEqual([{ space: 'relic', id, tries: 0 }]);
  expect(local.asked).toEqual([]);
  process.env.ORACLE_PRIVATE_VECTOR_SPACES = 'relic';
  await ask('relic', 'GET', '/api/search?q=three');
  expect(todo()).toEqual([]);
  expect(local.asked.filter((text) => text.includes('A made-up note about'))).toHaveLength(1); // the note as it is now, not the two older texts
  expect(local.asked.join()).not.toContain('about two');
});
