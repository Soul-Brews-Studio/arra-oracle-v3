/**
 * Re-record the golden files: `bun tests/indexer/golden-index/record.ts`.
 * Only for a deliberate change of what the indexer writes. A pure move of code must never need it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { indexFixture } from './vault.ts';

const dir = import.meta.dirname;
const first = await indexFixture(false);
const second = await indexFixture(true);
const write = (name: string, value: unknown) => fs.writeFileSync(path.join(dir, name), `${JSON.stringify(value, null, 1)}\n`);
write('rows.golden.json', first.rows);
write('fts.golden.json', first.fts);
write('after-delete.golden.json', second);
console.log(`rows ${first.rows.length}, fts ${first.fts.length}, after delete rows ${second.rows.length}, fts ${second.fts.length}`);
process.exit(0);
