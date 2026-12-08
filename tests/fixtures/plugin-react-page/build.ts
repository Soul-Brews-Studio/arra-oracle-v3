/**
 * Builds the fixture plugin into a plugin dir: `bun tests/fixtures/plugin-react-page/build.ts <outDir>` makes
 * <outDir>/fixture-page/ with plugin.json, fixture.page.mjs (the React page, bundled with the host's modules left
 * external: what a plugin author's build does), fixture.page.css and dom.page.mjs.
 */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const here = import.meta.dir;
/** Left to the host: the import map hands these the Studio's own copies (frontend/src/plugins/host-modules.ts). */
export const EXTERNAL = ['react', 'react-dom/client', 'react/jsx-runtime', 'react-router-dom', '@arra/ui'];

export async function buildFixture(outDir: string): Promise<string> {
  const dir = join(outDir, 'fixture-page');
  mkdirSync(dir, { recursive: true });
  const built = await Bun.build({
    entrypoints: [join(here, 'page.tsx')], target: 'browser', format: 'esm', external: EXTERNAL, minify: true,
    jsx: { runtime: 'automatic', development: false },
  });
  if (!built.success) throw new Error(built.logs.map(String).join('\n'));
  writeFileSync(join(dir, 'fixture.page.mjs'), await built.outputs[0].text());
  for (const file of ['plugin.json', 'fixture.page.css', 'dom.page.mjs']) copyFileSync(join(here, file), join(dir, file));
  writeFileSync(join(dir, 'index.ts'), 'export default () => ({ ok: true });\n');
  return dir;
}

if (import.meta.main) console.log(await buildFixture(process.argv[2] ?? '.'));
