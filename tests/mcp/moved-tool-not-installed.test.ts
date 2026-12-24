// #3157: a moved tool's hint says "not installed" (with the install step) only for a plugin that has no folder.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { proxyEnv } from './support/mcp-http.ts';
import { HEAD, MOVED, askRemote, askStdio } from './support/moved-tool.ts';
import { pluginFixture } from './support/remote-plugins.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

const TABLE = { ...MOVED, zzthere: { repo: 'Soul-Brews-Studio/arra-zzthere', paths: ['/api/zz-there'], tools: ['zz_there_tool'] } };
const NOT_INSTALLED = `${HEAD}, which is not installed. Install it: POST /api/plugins/install {"source":"Soul-Brews-Studio/arra-zzmoved","enable":true}, or the Studio Plugins page, Available tab`;

test('stdio and /mcp: no folder means not installed and how to install; a plugin whose folder is there is never called that', () => withMoved(TABLE, async () => {
  const fixture = pluginFixture('zzthere', [{ name: 'zz_there_tool' }], { enabled: false });
  try {
    const runtime = await fixture.load();
    for (const ask of [askStdio, askRemote]) {
      expect(await ask(runtime)).toEqual({ isError: true, text: NOT_INSTALLED });
      expect((await ask(runtime, 'zz_there_tool')).text).not.toContain('not installed');
    }
  } finally {
    fixture.cleanup();
  }
}));
