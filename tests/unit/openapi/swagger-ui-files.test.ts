/** The Swagger UI files in the repo are the ones of the pinned package, byte for byte. Needs no network. */
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import source from '@/openapi/swagger-ui/SOURCE.json';

const dir = join(import.meta.dir, '../../../src/openapi/swagger-ui');

test('each packed file has the sha256 written beside it, and no other file is there', async () => {
  const names = Object.keys(source.unpackedSha256);
  const hashes = await Promise.all(names.map(async (name) => createHash('sha256').update(Bun.gunzipSync(await Bun.file(join(dir, `${name}.gz`)).bytes())).digest('hex')));
  expect(Object.fromEntries(names.map((name, i) => [name, hashes[i]]))).toEqual(source.unpackedSha256);
  expect(readdirSync(dir).sort()).toEqual([...names.map((name) => `${name}.gz`), 'LICENSE', 'NOTICE', 'SOURCE.json', 'THIRD-PARTY.txt'].sort());
  expect(source.package).toContain(`${source.name}-${source.version}.tgz`);
});

test('the style loads nothing: every url() in it is data', async () => {
  const css = new TextDecoder().decode(Bun.gunzipSync(await Bun.file(join(dir, 'swagger-ui.css.gz')).bytes()));
  expect([...css.matchAll(/url\(\s*(?!["']?data:)[^)]{0,60}|@import[^;]{0,60}/g)].map(([hit]) => hit)).toEqual([]);
});
