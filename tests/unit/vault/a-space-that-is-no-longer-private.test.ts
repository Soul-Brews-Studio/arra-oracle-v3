// A space is taken off the list of private ones. Its notes stay where they are, and say in their heads that they are private: nobody reads them, and
// an index run refuses and says what to do. Done as it says, the space reads its notes again, and the run goes.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { call } from '@tests/_support/space-files-kit.ts';
import { dbMod, repoRoot } from '@tests/_support/note-writers-kit.ts';
import { headersOf, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { assertPrivateSpacesKnown } from '@/vault/private-setting.ts';

const FOLDER = path.join(repoRoot, 'ψ/tenants/relic'), LINE = 'arra_private: true\n';
const files = () => (fs.readdirSync(FOLDER, { recursive: true }) as string[]).filter((name) => name.endsWith('.md')).map((name) => path.join(FOLDER, name));
const seen = async (id: string) => (await call('GET', `/api/learn/${id}`, undefined, headersOf('relic'))).status;

test('the refusal says both steps, and with one of them alone the space does not read its notes', async () => {
  const id = await learnIn('relic', '# Quay\n\nThe made-up quay lesson.\n');
  process.env.ORACLE_PRIVATE_SPACES = 'vesper';
  const run = () => { assertPrivateSpacesKnown(path.join(repoRoot, 'ψ')); return reindex('relic'); };
  let says = ''; try { await run(); } catch (error) { says = (error as Error).message; }
  expect([says.includes('remove the .gitignore in its folder and the line `arra_private: true` in the heads of its files'), await seen(id)]).toEqual([true, 404]);
  fs.unlinkSync(path.join(FOLDER, '.gitignore')); await run();
  expect(await seen(id)).toBe(404);
  for (const file of files()) { const text = fs.readFileSync(file, 'utf-8'); expect(text.split(LINE).length).toBe(2); fs.writeFileSync(file, text.replace(LINE, '')); }
  await run();
  expect([await seen(id), dbMod.sqlite.query('SELECT DISTINCT tenant_id AS t FROM oracle_documents').all()]).toEqual([200, [{ t: 'relic' }]]);
});
