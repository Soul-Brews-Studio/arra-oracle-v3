import { afterAll, beforeAll, expect, test } from 'bun:test';
import { findLeftoverPluginServers, sweepLeftoverPluginServers } from '@/plugins/server-sweep.ts';
import type { UnifiedPluginServer } from '@/plugins/unified-server.ts';
import { cleanup, createFixture, firstRecorded, gone, spawnParent, waitFor } from './_harness.ts';

// #3155: a start-up sweep reports leftover servers of a previous run (parent pid 1, plugin command, plugin folder) and never kills.
const fx = createFixture('sweep');
const server: UnifiedPluginServer = { plugin: fx.pluginName, dir: fx.pluginDir, routePrefix: '/x', command: 'bun', args: ['server.ts'] };
const previous = { guard: process.env.ARRA_PLUGIN_GUARD, servers: process.env.ARRA_PLUGIN_SERVERS };
beforeAll(() => { process.env.ARRA_PLUGIN_GUARD = 'off'; process.env.ARRA_PLUGIN_SERVERS = 'on'; }); // guard off: the old behaviour, a SIGKILLed parent really leaves a child
afterAll(() => {
  cleanup(fx);
  for (const [name, value] of [['ARRA_PLUGIN_GUARD', previous.guard], ['ARRA_PLUGIN_SERVERS', previous.servers]] as const) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

test('a real leftover is reported by pid and left running', async () => {
  const parent = await spawnParent(fx, 'hang');
  const { pid } = await firstRecorded(fx);
  parent.kill('SIGKILL');
  await parent.exited;
  const found = await waitFor('the orphan to be re-parented to pid 1', () => {
    const rows = findLeftoverPluginServers([server]);
    return rows.length ? rows : undefined;
  });
  expect(found).toEqual([{ plugin: fx.pluginName, pid, dir: expect.stringContaining(fx.pluginName) }]);
  const warnings: string[] = [];
  sweepLeftoverPluginServers([server], (message) => warnings.push(message));
  expect(warnings.length).toBe(1);
  expect(warnings[0]).toContain(String(pid));
  expect(warnings[0]).toContain('Not stopped');
  expect(await gone([pid], 500)).toBe(false); // still there: the sweep only reports
  process.kill(pid, 'SIGKILL');
  expect(await gone([pid])).toBe(true);
}, 40_000);

test('rows that are not plugin servers are ignored', () => {
  const ps = ' 101 1 bun serve.ts\n 102 555 bun server.ts\n 103 1 bun other.ts\n 104 1 node app.js\n';
  const lsof = 'p101\nn/somewhere/else\n';
  const exec = (cmd: string[]) => (cmd[0] === 'ps' ? ps : lsof);
  expect(findLeftoverPluginServers([server], exec)).toEqual([]);
});

test('a matching command in the plugin folder with parent pid 1 is a leftover; with another parent it is not', () => {
  const ps = ` 201 1 bun server.ts\n 202 555 bun server.ts\n`;
  const exec = (cmd: string[]) => (cmd[0] === 'ps' ? ps : `p201\nn${fx.pluginDir}\n`);
  expect(findLeftoverPluginServers([server], exec)).toEqual([{ plugin: fx.pluginName, pid: 201, dir: fx.pluginDir }]);
});
