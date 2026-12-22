// A `private-vectors` that cannot be listed never stops a note write or removal, in any space, switched on or off (#3436).
import { afterAll, afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ask, ENV, local, root, send, sqlite, todo } from '@tests/_support/private-live-kit.ts';

const folder = path.join(root, 'private-vectors'), warnings: string[] = [], warn = console.warn;
console.warn = (...args: unknown[]) => { warnings.push(args.join(' ')); };
afterAll(() => { console.warn = warn; local.stop(); });
afterEach(() => {
  if (fs.existsSync(folder)) { fs.chmodSync(folder, 0o700); fs.rmSync(folder, { recursive: true }); }
  process.env.ORACLE_PRIVATE_VECTOR_SPACES = ENV.ORACLE_PRIVATE_VECTOR_SPACES;
});

const BROKEN = [
  ['a folder closed to everyone', () => fs.mkdirSync(folder, { mode: 0o000 })],
  ['a file of that name', () => fs.writeFileSync(folder, 'made-up')],
] as const;

for (const [name, breakIt] of BROKEN) for (const setting of [ENV.ORACLE_PRIVATE_VECTOR_SPACES, undefined]) {
  test(`${name}, setting ${setting ? 'on' : 'off'}: notes are written, found and removed, and a private removal is listed`, async () => {
    if (setting === undefined) delete process.env.ORACLE_PRIVATE_VECTOR_SPACES;
    breakIt();
    for (const space of ['default', 'acme', 'birch', 'relic']) {
      const word = `marker${space}${Math.random().toString(36).slice(2, 8)}`;
      const learned = await ask(space, 'POST', '/api/learn', { pattern: `A made-up note about ${word}` });
      expect(learned.status).toBe(200);
      const found = await send(space, 'GET', `/api/search?mode=fts&q=${word}`);
      expect(found.body.results.map((hit: { id: string }) => hit.id)).toContain(learned.body.id);
      sqlite.run('DELETE FROM private_vector_todo');
      expect((await ask(space, 'DELETE', `/api/learn/${learned.body.id}`)).status).toBe(200);
      // every private space is followed, so no removal is lost; a space that is not private never is
      expect(todo().map((row) => row.space)).toEqual(space === 'birch' || space === 'relic' ? [space] : []);
    }
  });
}

test('it is said once, without the id of a space or a path', () => {
  const said = warnings.filter((line) => line.includes('[PrivateVectors] the folder of the private stores cannot be listed'));
  expect(said).toHaveLength(1);
  expect(said[0]).not.toMatch(/relic|cedar|birch|private-vectors/);
});
