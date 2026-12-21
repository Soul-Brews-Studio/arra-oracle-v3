// #3157: a moved tool whose plugin is installed and on but degraded says so, with the reason the plugin runtime gives.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { withMoved } from '@/catalog/moved.ts';
import { proxyEnv } from './support/mcp-http.ts';
import { HEAD, MOVED, TOOL, askRemote, askStdio } from './support/moved-tool.ts';
import { pluginFixture } from './support/remote-plugins.ts';

let restore: () => void;
beforeEach(() => { restore = proxyEnv(); });
afterEach(() => restore());

test('stdio and /mcp: installed and on, degraded, and why (the loader refused it for a missing dependency)', () => withMoved(MOVED, async () => {
  const fixture = pluginFixture('zzmoved', [{ name: TOOL }], { depends: ['zz-ghost'] });
  try {
    const runtime = await fixture.load();
    const reason = runtime.pluginStatuses().find((status) => status.name === 'zzmoved')?.error;
    expect(reason).toContain('missing dependency "zz-ghost"');
    const degraded = { isError: true, text: `${HEAD}, which is installed and on, but is degraded, so the tool is not served: ${reason}` };
    expect(await askStdio(runtime)).toEqual(degraded);
    expect(await askRemote(runtime)).toEqual(degraded);
  } finally {
    fixture.cleanup();
  }
}));
