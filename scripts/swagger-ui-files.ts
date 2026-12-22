#!/usr/bin/env bun
/**
 * Makes the files of src/openapi/swagger-ui/ again from the npm package named in its SOURCE.json: download, check the
 * sha512 of the package and the sha256 of each file, then write them. For another version change SOURCE.json first; a hash
 * that does not match stops here and is printed. The only time the network is needed.
 */
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import source from '../src/openapi/swagger-ui/SOURCE.json' with { type: 'json' };

const dir = join(import.meta.dir, '../src/openapi/swagger-ui');
const answer = await fetch(source.package);
if (!answer.ok) throw new Error(`${source.package} answered ${answer.status}`);
const pack = new Uint8Array(await answer.arrayBuffer());
same('the package', createHash('sha512').update(pack).digest('base64'), source.sha512);

const read = (name: string): Uint8Array => {
  const tar = Bun.spawnSync(['tar', '-xzOf', '-', `package/${name}`], { stdin: pack });
  if (tar.exitCode !== 0) throw new Error(tar.stderr.toString());
  return new Uint8Array(tar.stdout);
};
const files = Object.entries(source.unpackedSha256).map(([name, sha256]) => {
  const bytes = read(name);
  same(name, createHash('sha256').update(bytes).digest('hex'), sha256);
  return { name, bytes };
});
for (const { name, bytes } of files) await Bun.write(join(dir, `${name}.gz`), Bun.gzipSync(bytes as Uint8Array<ArrayBuffer>, { level: 9 }));
for (const [name, to] of [['LICENSE', 'LICENSE'], ['NOTICE', 'NOTICE'], ['swagger-ui-bundle.js.LICENSE.txt', 'THIRD-PARTY.txt']]) await Bun.write(join(dir, to!), read(name!));
console.log(`${source.name} ${source.version}: ${files.length} files written`);

function same(what: string, got: string, want: string): void {
  if (got !== want) throw new Error(`${what}: hash is ${got}, SOURCE.json says ${want}`);
}
