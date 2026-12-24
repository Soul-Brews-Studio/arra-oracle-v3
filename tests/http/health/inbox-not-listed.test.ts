// The inbox lists the plain files of its hand-off folder. What it leaves out because it is no page of the folder (a link, a second name of another file, or every
// entry when the folder is reached through a link below the ψ) is counted in GET /api/health, so an owner who sees less in the inbox also sees why.
// A ψ that is itself a link (a vault) is the server's own folder all the same. Made-up pages in a temp folder.
import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { listHandoffFiles } from '@/knowledge/inbox.ts';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';

const options = { vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: 'x' }), embedderRuntime: async () => ({ status: 'ok', provider: 'none' }), entityCoverage: () => ({ docsIndexed: 1, docsLinked: 1, ratio: 1 }), pluginStatuses: () => [] };
let back = () => {};
afterEach(() => { back(); back = () => {}; });

/** A notes root with `pages` hand-offs; health's `inbox` and the names the inbox lists. */
async function seen(lay: (root: string, handoff: string) => void): Promise<{ inbox: unknown; listed: string[] }> {
  const root = fs.realpathSync(tempDir('inbox-count-')), handoff = path.join(root, 'ψ', 'inbox', 'handoff');
  lay(root, handoff);
  back = setEnv({ ORACLE_REPO_ROOT: root });
  const health = await (await createHealthRoutes(options as never).handle(new Request('http://127.0.0.1/api/health'))).json() as { inbox?: unknown };
  return { inbox: health.inbox, listed: listHandoffFiles(handoff, root).map((file) => file.filename) };
}
const page = (dir: string, name: string) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, name), `# ${name}\n\nhanded over\n`); };

test('plain pages only: all are listed and health has no word about the inbox', async () => {
  expect(await seen((_, handoff) => { page(handoff, '2026-05-01_10-00_a.md'); page(handoff, '2026-05-01_11-00_b.md'); })).toEqual({ inbox: undefined, listed: ['2026-05-01_11-00_b.md', '2026-05-01_10-00_a.md'] });
});

test('a link and a second name of another file in the folder are not listed, and health counts them', async () => {
  const { inbox, listed } = await seen((root, handoff) => {
    page(handoff, '2026-05-01_10-00_a.md'); page(path.join(root, 'elsewhere'), 'kept.md');
    fs.symlinkSync(path.join(root, 'elsewhere', 'kept.md'), path.join(handoff, '2026-05-01_12-00_link.md'));
    fs.linkSync(path.join(root, 'elsewhere', 'kept.md'), path.join(handoff, '2026-05-01_13-00_second-name.md'));
  });
  expect([listed, inbox]).toEqual([['2026-05-01_10-00_a.md'], { notListed: 2, why: expect.stringContaining('a folder below it not') }]);
});

test('a hand-off folder that is reached through a link below the ψ shows an empty inbox, and health counts every entry', async () => {
  const { inbox, listed } = await seen((root, handoff) => {
    page(path.join(root, 'elsewhere', 'handoff'), '2026-05-01_10-00_a.md'); page(path.join(root, 'elsewhere', 'handoff'), '2026-05-01_11-00_b.md');
    fs.mkdirSync(path.join(root, 'ψ'), { recursive: true });
    fs.symlinkSync(path.join(root, 'elsewhere'), path.dirname(handoff));
  });
  expect([listed, inbox]).toMatchObject([[], { notListed: 2 }]);
});

test('a ψ that is itself a link is the server\'s own: its pages are listed and nothing is counted', async () => {
  expect(await seen((root, handoff) => {
    page(path.join(root, 'vault', 'inbox', 'handoff'), '2026-05-01_10-00_a.md');
    fs.symlinkSync(path.join(root, 'vault'), path.dirname(path.dirname(handoff)));
  })).toEqual({ inbox: undefined, listed: ['2026-05-01_10-00_a.md'] });
});
