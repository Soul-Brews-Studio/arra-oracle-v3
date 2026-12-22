// `private-store` in a process of its own that is killed (SIGKILL) after the first batch left the shared store (#3436).
import { privateStoreCommand } from '@/cli/commands/private-store-cli.ts';

await privateStoreCommand(process.argv.slice(2), { hooks: { batchSize: 1, batchRemoved: () => { process.kill(process.pid, 'SIGKILL'); } } });
