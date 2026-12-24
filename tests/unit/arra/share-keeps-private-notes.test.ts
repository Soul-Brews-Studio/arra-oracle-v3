// The vault is read by everybody and pushed: a share takes nothing from a private space, by id, by path, or from inside it.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, repoRoot, root, row, seed, write } from '@tests/_support/note-writers-kit.ts';
import { learnBefore, learnIn, runWithTenant } from '@tests/_support/space-notes-kit.ts';

const { noteFrom } = await import('@/arra/vault.ts');
const { retire, retiredFile } = await import('@/arra/retire.ts');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const share = (input: { id?: string; file?: string; text?: string; title?: string }, space?: string) => runWithTenant(space, () => noteFrom(dbMod.sqlite, input));
const abs = (file: string) => path.join(repoRoot, file);

test('inside the private space every share is refused', async () => {
  const id = await learnIn('relic', 'the hushword beacon');
  for (const input of [{ id }, { text: 'hushword' }, { file: abs(row(id)!.source_file) }]) expect(() => share(input, 'relic')).toThrow('private space');
});

test('a row of RETIRED.md is refused there too: it is committed and pushed', () => {
  expect(() => runWithTenant('relic', () => retire({ thing: 'hushword', successor: 'nothing', why: 'hushword' }))).toThrow('private space');
  expect(fs.existsSync(retiredFile())).toBe(false);
});

test('another caller shares no private file by its path: own folder, shared folder, a trace, a copy elsewhere', async () => {
  const own = row(await learnIn('relic', 'the hushword lantern'))!.source_file;
  const old = row(await learnBefore('relic', 'the hushword anchor'))!.source_file;
  const trace = 'ψ/memory/learnings/2026-12-01_trace-hushword.md';
  write(trace, 'the hushword trace\n');
  dbMod.db.insert(dbMod.traceLog).values({ traceId: 't', tenantId: 'relic', query: 'q', foundLearnings: JSON.stringify([trace]), createdAt: 1, updatedAt: 1 }).run();
  const copy = path.join(root, 'elsewhere/ψ/memory/other-name.md');
  fs.mkdirSync(path.dirname(copy), { recursive: true });
  fs.copyFileSync(abs(old), copy);
  const link = path.join(root, 'elsewhere/ψ/memory/link.md');
  fs.symlinkSync(abs(own), link);
  for (const file of [abs(own), abs(old), abs(trace), copy, link]) for (const space of [undefined, 'cedar']) expect(() => share({ file }, space)).toThrow('another space');
});

test('an old index copy of a private note is no document, and neither is a private id asked for under every space', async () => {
  const id = await learnBefore('relic', 'the hushword kettle');
  seed({ id: 'old-copy_0', sourceFile: row(id)!.source_file, createdBy: 'indexer', content: 'the hushword kettle' });
  expect(() => share({ id: 'old-copy_0' })).toThrow('no document');
  let said = '';
  await createTenantFetch(async () => { try { noteFrom(dbMod.sqlite, { id }); } catch (error) { said = (error as Error).message; } return new Response('ok'); }, () => null)(new Request('http://local/', { headers: { 'x-oracle-tenant': '*' } }));
  expect(said).toContain('no document');
});

test('the default space still shares its own note, by id and by path', async () => {
  const id = await learnIn('default', 'an open harbor');
  expect(share({ id }).body).toContain('an open harbor');
  expect(share({ file: abs(row(id)!.source_file) }).body).toContain('an open harbor');
});
