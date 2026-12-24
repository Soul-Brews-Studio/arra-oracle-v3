/**
 * One of two processes that write at once (pointer-run-two-processes.test.ts). `<db> <name> <rounds> add|replace`: each round stores one note; with `replace`
 * the one of the round before goes. All notes share their concepts, so both processes write the same rows.
 */
import { createDatabase } from '@/db/index.ts';
import { replacePointersForRun } from '@/search/pointer-run.ts';

const [file, name, rounds, how] = process.argv.slice(2) as [string, string, string, string];
const { sqlite } = createDatabase(file);
console.log('ready');
for await (const line of console) if (line === 'go') break;
let before: string[] = [];
for (let round = 0; round < Number(rounds); round++) {
  const documentId = `${name}-${String(round).padStart(4, '0')}`;
  const concepts = Array.from({ length: 40 }, (_, i) => `shared-${i}`), content = 'The same words in each of them.';
  await replacePointersForRun(sqlite, 'default', [{ documentId, tenantId: 'default', timestamp: 0, concepts, content }], before);
  if (how === 'replace') before = [documentId];
}
process.exit(0);
