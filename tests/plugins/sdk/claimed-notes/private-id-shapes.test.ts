// No shape of id gets a private note out: not its id, not its text, not a vector (#3436). A note's own id may hold the entity marker.
import { expect, test } from 'bun:test';
import { MAX_ATTEMPTS } from '@/indexer/jobs.ts';
import { newHost, ownersList, useNotes, workBatch } from './_kit.ts';

const kit = useNotes();
const PRIVATE_NOTES = ['pn', 'qn:entity:b', 'wn__chunk_0', 'en:entity:', 'xn:entity'];
const PRIVATE_IDS = [
  ...PRIVATE_NOTES, 'pn:entity:k', 'pn__chunk_3', 'pn:entity:k__chunk_2', 'pn__chunk_1:entity:k', 'pn:entity:', 'pn:entity:k:entity:l',
  'qn:entity:b:entity:k', 'qn:entity:b__chunk_1', 'wn__chunk_0:entity:k', 'wn__chunk_0__chunk_2', 'en:entity::entity:k', 'xn:entity:entity:k',
];
const NO_ROW = ['PN', 'QN:ENTITY:B', 'pn:ENTITY:k', 'wn', 'deleted-note', 'deleted-note:entity:k'];
const ANY = /pn|qn|wn|en:|xn|deleted|birch/i;

test.each([...PRIVATE_IDS, ...NO_ROW])('%s: not handed out, not listed, no text, no vector; its job says why it ended', async (id) => {
  for (const note of PRIVATE_NOTES) kit.note(note, 'birch');
  kit.note('open', 'default'); kit.job('j1', id); kit.job('j2', 'open');
  process.env.ORACLE_PRIVATE_SPACES = 'Birch';
  const host = newHost();
  expect((await ownersList(host)).map((row) => row.doc_id)).toEqual(['open', NO_ROW.includes(id) ? '(gone)' : '(private)']);
  expect(await workBatch(host)).toEqual(['words of open']);
  expect(kit.row('j1')).toEqual({ status: 'error', attempts: MAX_ATTEMPTS, error: NO_ROW.includes(id) ? 'gone: the note is no longer there' : 'private space: keyword search only, no vector' });
  expect(await host.indexing!.docText(id)).toBeNull();
  if (!NO_ROW.includes(id)) await (await host.vector!.connect('m')).addDocuments([{ id, document: 'x', metadata: {}, vector: [1] }]).catch(() => {});
  expect([...kit.stored.keys()]).toEqual(['open']);
  expect(JSON.stringify([await ownersList(host), await host.indexing!.list()])).not.toMatch(ANY);
});

test('an open note whose own id looks like a part of a private one keeps its job, its text and its vector', async () => {
  kit.note('pn', 'birch');
  for (const id of ['pn:entity:x', 'pn__chunk_0']) { kit.note(id, 'default'); kit.job(`j ${id}`, id); }
  process.env.ORACLE_PRIVATE_SPACES = 'birch';
  expect((await workBatch(newHost())).length).toBe(2);
  expect([...kit.stored.keys()].sort()).toEqual(['pn:entity:x', 'pn__chunk_0']);
});

test('a claimed note whose id looks like a chunk of another space\'s note gets its vector in its own space', async () => {
  kit.note('c1', 'default'); kit.note('c1__chunk_0', 'cedar'); kit.job('j', 'c1__chunk_0');
  await workBatch(newHost());
  expect(kit.row('j').status).toBe('done');
  expect(kit.stored.get('c1__chunk_0')?.metadata.tenant_id).toBe('cedar');
});
