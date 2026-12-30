// The real server start with one made-up extension, whose job says for whom it runs: at once, and from a timer as a worker does.
import { createExtensionRegistry } from '@/extensions/registry.ts';
import { BUILTIN_EXTENSIONS, setExtensionsForTests } from '@/extensions/index.ts';
import { callerMay } from '@/plugins/standing.ts';
import { startServer } from '@/server.ts';

const say = (when: string) => console.log(`JOB ${when} owner=${callerMay(false)}`);
setExtensionsForTests(createExtensionRegistry([...BUILTIN_EXTENSIONS, { name: 'zz-job', what: 'made up', jobs: () => [{ name: 'zz', start: () => { say('start'); setTimeout(() => say('timer'), 5); }, stop: () => {} }] }] as never));
const server = await startServer({ writePidFile: false });
console.log(`HTTP Server listening on http://localhost:${server.port}`);
