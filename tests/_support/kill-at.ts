/**
 * A preload for tests of `arra again`: the start-over is killed at the point that KILL_AT names, as by a power cut, and every run at the same one.
 *
 *   copying   the copy of the index is begun and not done
 *   reading   its inner half reads a file anew
 *   vectors   a text is about to be sent to the embedder, which never answers: this process must be ended by somebody, it does not end by itself
 *   between   the vectors have changed places, the words not yet
 *
 * Its process stands in the name of its workspace, so that whoever gets to the point can kill it. Who that was is written into the file KILL_LOG.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const at = process.env.KILL_AT, isInner = process.argv.some((one) => /own\/again-read\.ts$/.test(one));
const inWorkspace = /^new-(\d+)$/.exec(path.basename(process.env.ORACLE_DATA_DIR ?? ''));

function kill(): void {
  const pid = inWorkspace ? Number(inWorkspace[1]) : process.pid;
  fs.writeFileSync(process.env.KILL_LOG!, String(process.pid));
  process.kill(pid, 'SIGKILL');
}

if (at === 'copying') {
  const query = Database.prototype.query;
  Database.prototype.query = function (this: Database, sql: string) {
    if (!sql.startsWith('VACUUM INTO')) return query.call(this, sql);
    return { run(to: string) { fs.writeFileSync(to, 'the beginning of a copy'); kill(); } };
  } as typeof query;
}

if (at === 'reading' && isInner) {
  const read = fs.readFileSync;
  fs.readFileSync = ((file: string, ...how: []) => {
    if (String(file).endsWith('.md')) { fs.readFileSync = read; kill(); }
    return read(file, ...how);
  }) as typeof read;
}

if (at === 'vectors' && inWorkspace) {
  const ask = globalThis.fetch;
  globalThis.fetch = Object.assign((...request: Parameters<typeof fetch>) => {
    if (!String(request[0]).endsWith('/api/embed')) return ask(...request);
    kill();
    return new Promise<Response>(() => { setInterval(() => {}, 1000); });
  }, ask) as typeof fetch;
}

if (at === 'between') {
  Bun.plugin({
    name: 'kill between the two exchanges',
    setup(build) {
      build.onLoad({ filter: /src\/own\/change-places\.ts$/ }, ({ path: file }) => {
        const source = fs.readFileSync(file, 'utf8').replace('export function changePlaces(', 'function exchange(');
        const killed = "export function changePlaces(a: string, b: string) { exchange(a, b); process.kill(process.pid, 'SIGKILL'); }";
        return { loader: 'ts', contents: `${source}\n${killed}\n` };
      });
    },
  });
}
