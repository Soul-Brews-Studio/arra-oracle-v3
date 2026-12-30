/**
 * A preload that writes into the file named in PROGRAMS_LOG, a line for each: `program <pid>` for every program that starts, and `port <pid>` for one that
 * would listen. That one ends there.
 */
import { appendFileSync } from 'node:fs';
import net from 'node:net';

const write = (what: string) => appendFileSync(process.env.PROGRAMS_LOG!, `${what} ${process.pid}\n`);
const listens = ((): never => { write('port'); process.exit(99); }) as never;
write('program');
Bun.serve = listens;
Bun.listen = listens;
net.Server.prototype.listen = listens;
