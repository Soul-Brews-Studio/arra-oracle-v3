/**
 * A minimal "arra process" for the #3155 tests: loads the plugins under argv[2], starts their servers, prints READY, then ends in
 * the way argv[3] says. `stop` calls the runtime's stop and exits, `exit` exits without stopping (a test that forgot), `hang`
 * stays alive until the test kills it.
 */
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { startUnifiedPluginServers } from '@/plugins/unified-server.ts';

const [dir, mode] = process.argv.slice(2) as [string, 'stop' | 'exit' | 'hang'];
const runtime = await loadUnifiedPlugins({ dirs: [dir] });
const servers = await startUnifiedPluginServers(runtime.servers);
console.log(`READY started=${servers.started}`);

if (mode === 'stop') { await servers.stop(); process.exit(0); }
if (mode === 'exit') process.exit(0);
setInterval(() => {}, 1000);
