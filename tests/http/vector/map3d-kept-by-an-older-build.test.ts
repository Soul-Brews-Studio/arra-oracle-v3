// A server answers GET /api/map3d right after a start with the body the last one kept on the disk, before anything has asked what is closed now. A body an
// older build kept, or one from before a space was private, names notes that nobody else may see: it is not read (src/db/map3d-disk.ts).
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { Elysia } from 'elysia';
import { clear, dbMod, fileOf, longText, oldNote, own, seed } from '@tests/_support/move-notes-kit.ts';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { map3dDiskPath, map3dKept } from '@/db/map3d-disk.ts';
import { createTenantFetch } from '@/middleware/tenant.ts';

const { default: route } = await import('@/routes/vector/map3d.ts');
const app = new Elysia().use(route as never), ask = createTenantFetch((request) => (app as never as { handle(r: Request): Promise<Response> }).handle(request), () => null);
const { sqlite } = dbMod, file = sqlite.filename, NOTE = 'learning_2026-12-01_quillmark', OPEN = 'learning_2026-12-03_harbor', CEDARS = 'learning_2026-12-04_mossgate';
const map = async (space?: string) => { const answer = await ask(new Request('http://local/api/map3d', { headers: space ? headersOf(space) : {} })); return { status: answer.status, text: await answer.text() }; };
const older = (space: string) => path.join(path.dirname(file), '.cache', `map3d.${path.basename(file)}.${space}.json`);
const body = (space: string) => `{"documents":[{"id":"${NOTE}_0","title":"The quillmark lesson","type":"learning","of":"${space}"}],"total":1}`;

beforeEach(() => {
  clear(); fs.rmSync(path.dirname(older('x')), { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic';
  oldNote(NOTE, longText('quillmark'));
  seed({ id: `${NOTE}_0`, sourceFile: fileOf(NOTE), createdBy: 'indexer', content: 'The quillmark lesson' });
  seed({ id: OPEN, sourceFile: fileOf(OPEN), createdBy: 'oracle_learn', content: 'an open harbor', file: true });
});

test('the first answer after the start, and the ones after it, are not the body an older build kept', async () => {
  fs.mkdirSync(path.dirname(older('x')), { recursive: true });
  for (const space of ['default', 'all', 'cedar']) fs.writeFileSync(older(space), body(space));
  for (const turn of [1, 2]) for (const who of [undefined, 'default', 'cedar']) {
    const { status, text } = await map(who);
    expect([turn, who, status, text.includes('quillmark'), text.includes('harbor')]).toEqual([turn, who, 200, false, who !== 'cedar']);
  }
  fs.writeFileSync(older('default'), body('default')); // it ran again for some days
  expect((await map()).text).not.toContain('quillmark');
});

test('a body from before a space was private is not read once it is: a copy of its note was open until then', async () => {
  seed({ id: CEDARS, sourceFile: fileOf(CEDARS), createdBy: 'oracle_learn', content: longText('mossgate'), file: true }); own(CEDARS, 'cedar');
  seed({ id: `${CEDARS}_0`, sourceFile: fileOf(CEDARS), createdBy: 'indexer', content: 'The mossgate lesson' });
  sqlite.exec("DELETE FROM settings WHERE key = 'private_closed_notes'");
  expect((await map()).text).toContain('mossgate');
  for (let i = 0; i < 100 && !map3dKept(file, 'default'); i += 1) await Bun.sleep(20); // written after the answer
  const kept = map3dDiskPath(file, 'default');
  expect(fs.readFileSync(kept, 'utf-8')).toContain('mossgate');
  process.env.ORACLE_PRIVATE_SPACES = 'relic,cedar';
  try {
    for (const who of [undefined, 'default', '*']) expect([who, (await map(who)).text.includes('mossgate')]).toEqual([who, false]);
    expect(map3dDiskPath(file, 'default')).not.toBe(kept);
  } finally { process.env.ORACLE_PRIVATE_SPACES = 'relic'; }
});
