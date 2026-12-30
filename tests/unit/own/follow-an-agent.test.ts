/** The process of an agent stays open for hours. It looks at the folders when it starts and when the agent speaks, not more often than each 20 s. */
import { afterAll, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { tempDir } from '@tests/_support/temp-dir.ts';

const data = process.env.ORACLE_DATA_DIR!, folder = path.join(fs.realpathSync(tempDir('agent-')), 'notes'), agent = new PassThrough();
Object.assign(process.env, { ORACLE_DB_PATH: path.join(data, 'oracle.db'), ARRA_EMBEDDERS: 'none' }); // before anything opens the index
const put = (name: string, words: string) => { fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, name), words); };
put('a.md', 'The heron nests on the old crane.\n');
fs.writeFileSync(path.join(data, 'arra.json'), JSON.stringify({ id: 'x', name: 'x', createdAt: '', vaults: [], folders: [folder] }));
const { followAnAgent, inTurn } = await import('@/own/up-to-date.ts'), { notesKnown } = await import('@/own/folders.ts');

let ahead = 0;
const now = performance.now.bind(performance), clock = spyOn(performance, 'now').mockImplementation(() => now() + ahead);
afterAll(() => { clock.mockRestore(); agent.destroy(); });
/** Waits until so many are known and the look is over. */
async function knows(notes: number): Promise<number> {
  for (let i = 0; i < 200 && notesKnown() !== notes; i++) await Bun.sleep(10);
  await inTurn(() => Bun.sleep(10), 5000);
  return notesKnown();
}

test('at its start, and when the agent speaks again after a while', async () => {
  followAnAgent(agent);
  expect(await knows(1)).toBe(1);
  put('b.md', 'The mill stands by the river since the war.\n');
  agent.write('a question right after it');
  await Bun.sleep(200);
  expect(notesKnown()).toBe(1);
  ahead += 21_000;
  agent.write('a question 21 s later');
  expect(await knows(2)).toBe(2);
});

test('a look that fails is said for whoever reads the log, and the next one comes as if nothing had been', async () => {
  const said = spyOn(console, 'error').mockImplementation(() => {}), lock = path.join(data, 'own-reading.lock');
  fs.rmSync(lock);
  fs.mkdirSync(lock); // it cannot be opened
  ahead += 21_000;
  agent.write('x');
  for (let i = 0; i < 200 && !said.mock.calls.length; i++) await Bun.sleep(10);
  expect(String(said.mock.calls[0])).toContain('[own arra] a look at the folders failed:');
  said.mockRestore();
  fs.rmdirSync(lock);
  put('c.md', 'The lamp in the harbour is green.\n');
  ahead += 21_000;
  agent.write('x');
  expect(await knows(3)).toBe(3);
});
