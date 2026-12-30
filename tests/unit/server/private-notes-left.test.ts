// A server with private spaces says what an older build left outside them: one log line, and a field in /api/health until
// it is put right. Numbers only: health answers without a token. The numbers are those of the move's dry run.
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, fileOf, move, oldNote, read, seed, write } from '@tests/_support/move-notes-kit.ts';
import { noteVectorsToRemove, vectorsRemoved } from '@/indexer/vectors-to-remove.ts';
import { createRoutes } from '@/routes/health/routes.gen.ts';
import { countPrivateNotes, privateNotesHealth, RECHECK_CLEAN_MS, RECHECK_MS } from '@/server/private-notes-left.ts';

const PRIVATE = process.env.ORACLE_PRIVATE_SPACES!, WORKER = process.env.ORACLE_COUNT_WORKER;
const app = createRoutes({
  vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: 'x' }), embedderRuntime: async () => ({ status: 'ok', provider: 'none' }),
  entityCoverage: () => ({ docsIndexed: 1, docsLinked: 1, ratio: 1 }), pluginStatuses: () => [],
} as any);
const health = async () => await (await app.handle(new Request('http://127.0.0.1/api/health'))).text();
const field = async () => (JSON.parse(await health()) as { privateNotes?: Record<string, unknown> }).privateNotes;
/** A server that just started: nothing is known yet. */
const fresh = async () => { process.env.ORACLE_PRIVATE_SPACES = ''; await countPrivateNotes(); process.env.ORACLE_PRIVATE_SPACES = PRIVATE; };

let said: string[] = [];
let spy: ReturnType<typeof spyOn>;
beforeEach(async () => {
  clear(); await fresh();
  said = [];
  spy = spyOn(console, 'warn').mockImplementation((...args: unknown[]) => { said.push(args.join(' ')); });
});
afterEach(() => { spy.mockRestore(); process.env.ORACLE_PRIVATE_SPACES = PRIVATE; if (WORKER === undefined) delete process.env.ORACLE_COUNT_WORKER; else process.env.ORACLE_COUNT_WORKER = WORKER; });

const rememberVectors = () => noteVectorsToRemove(dbMod.sqlite, ['gone_0', 'gone_1']);
const ID = 'learning_2026-12-08_fernleft';
function leave(): void {
  oldNote(ID, '# Fern\n\nfernleftx words');
  for (const n of [0, 1]) seed({ id: `${ID}_${n}`, sourceFile: fileOf(ID), createdBy: 'oracle_learn', content: 'fernleftx words' });
}

test('nothing left: no line, no field', async () => {
  seed({ id: 'learning_open', sourceFile: fileOf('learning_open'), createdBy: 'oracle_learn', file: true });
  await countPrivateNotes();
  expect(await field()).toBeUndefined();
  expect(said).toEqual([]);
});

for (const worker of ['0', '1']) test(`something left: one line and a field with numbers only (count worker: ${worker})`, async () => {
  process.env.ORACLE_COUNT_WORKER = worker;
  leave();
  const counting = countPrivateNotes();
  expect(await field()).toEqual({ status: 'counting' }); // not known yet is not the same as nothing
  await counting; await countPrivateNotes();
  expect(await field()).toMatchObject({ status: 'warning', copies: 2, files: 1, run: 'bun run src/cli/index.ts notes move-private-files' });
  expect(said).toHaveLength(1);
  for (const text of [said[0]!, JSON.stringify(await field())]) for (const word of ['relic', 'fernleft', 'ψ', 'learning_', '.md']) expect(text).not.toContain(word);
  expect(await health()).not.toContain('relic');
});

test('it goes away without a restart, after the move and after an index run', async () => {
  leave();
  await countPrivateNotes();
  const old = read(fileOf(ID));
  move();
  expect(privateNotesHealth(Date.now())).toBeDefined(); // health does not count on every call
  privateNotesHealth(Date.now() + RECHECK_MS); await countPrivateNotes();
  expect(await field()).toMatchObject({ copies: 0, files: 0, vectors: 2 }); // the last step of the command takes the vectors
  vectorsRemoved(dbMod.sqlite, []);
  await countPrivateNotes();
  expect(await field()).toBeUndefined();
  write(fileOf(ID), old); // the old copy comes back, say from a vault repo
  await fresh(); await countPrivateNotes();
  expect(await field()).toMatchObject({ copies: 0, files: 1 });
  clear(); leave(); await reindex(); await countPrivateNotes();
  expect(await field()).toMatchObject({ copies: 0, files: 1 }); // the run took the copies; the file is the move's
});

test('health starts the new count itself, after a while', async () => {
  let counts = 0;
  const count = async () => { counts += 1; return { copies: 0, files: counts === 1 ? 1 : 0, vectors: 0, unsure: 0 }; };
  await countPrivateNotes(count);
  privateNotesHealth(Date.now() + RECHECK_MS - 1000, count);
  expect(counts).toBe(1);
  privateNotesHealth(Date.now() + RECHECK_MS, count);
  expect(counts).toBe(2);
  await Bun.sleep(1);
  expect(privateNotesHealth()).toBeUndefined();
});

test('nothing was left: health counts again all the same, more rarely, and what came to lie there since is said, in the log once', async () => {
  let counts = 0;
  const count = async () => { counts += 1; return { copies: 0, files: counts > 1 ? 1 : 0, vectors: 0, unsure: 0, quotes: 0, handoffs: 0 }; };
  await countPrivateNotes(count);
  const at = Date.now();
  expect([privateNotesHealth(at + RECHECK_CLEAN_MS - 1000, count), counts]).toEqual([undefined, 1]);
  privateNotesHealth(at + RECHECK_CLEAN_MS + 1000, count);
  expect(counts).toBe(2);
  await Bun.sleep(1);
  expect(privateNotesHealth()).toMatchObject({ status: 'warning', files: 1 });
  await countPrivateNotes(count);
  expect(said).toHaveLength(1);
});

test('only vectors of removed copies are left: a warning, and the same move finishes them', async () => {
  rememberVectors();
  await countPrivateNotes();
  expect(await field()).toMatchObject({ status: 'warning', copies: 0, files: 0, vectors: 2, run: 'bun run src/cli/index.ts notes move-private-files' });
});

test('only a file of uncertain owner is left: not a warning, and not nothing', async () => {
  oldNote(ID, 'the fernleftx words\n');
  write(fileOf(ID), 'bread, flour and water\n');
  await countPrivateNotes();
  expect(await field()).toEqual({ status: 'look', unsure: 1, quotes: 0, handoffs: 0, run: 'bun run src/cli/index.ts notes move-private-files --names' });
});

test('one row that only quotes, or one old handoff, keeps health on look', async () => {
  for (const left of [{ quotes: 1, handoffs: 0 }, { quotes: 0, handoffs: 1 }]) {
    await countPrivateNotes(async () => ({ copies: 0, files: 0, vectors: 0, unsure: 0, ...left }));
    expect(await field()).toMatchObject({ status: 'look', ...left });
  }
});

test('a count that fails is not "nothing left"', async () => {
  await countPrivateNotes(async () => { throw new Error('/some/path of relic'); });
  expect(await field()).toEqual({ status: 'not counted' });
  expect(said.join()).not.toContain('relic');
  await countPrivateNotes(async () => ({ copies: 0, files: 0, vectors: 0, unsure: 0, quotes: 0, handoffs: 0 }));
  for (const _ of [1, 2]) await countPrivateNotes(async () => { throw new Error('/some/path of relic'); }); // later, on a server that was clean: health sends the reader to the log
  expect([await field(), said.length]).toEqual([{ status: 'not counted' }, 2]);
});

test('a server without private spaces counts nothing', async () => {
  leave();
  process.env.ORACLE_PRIVATE_SPACES = '';
  let counts = 0;
  await countPrivateNotes(async () => { counts += 1; return { copies: 1, files: 1, vectors: 0, unsure: 0 }; });
  expect([counts, await field()]).toEqual([0, undefined]);
  expect(dbMod.sqlite.query('SELECT count(*) AS n FROM oracle_documents').get()).toEqual({ n: 3 });
});
