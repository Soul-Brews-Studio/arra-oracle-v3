/**
 * A preload for tests of `arra again` and `arra forget <folder>`: the run is killed at the point that KILL_AT names, as by a power cut, always there.
 *
 *   copying   the copy of the index is begun and not done
 *   reading   its inner half reads a file anew
 *   vectors   a text is about to be sent to the embedder, which never answers: this process must be ended by somebody, it does not end by itself
 *   between   the vectors have changed places, the words not yet
 *   settings  both have, and the settings not yet: they name another model than the one that made the vectors
 *
 *   record    `forget`: what the last look at the folder wrote down is about to go
 *   list      `forget`: the list of folders is about to be written
 *
 *   rows      a note goes: its rows are gone, its vectors are there
 *   line      its vectors are gone too, their lines in the list are there
 *
 * The process of a start-over stands in the name of its workspace, so that whoever gets to the point can kill it. Who that was is written into the file
 * KILL_LOG.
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

if (at === 'record') {
  const query = Database.prototype.query;
  Database.prototype.query = function (this: Database, sql: string) {
    if (sql === 'DELETE FROM settings WHERE key = ?') kill();
    return query.call(this, sql);
  } as typeof query;
}

if (at === 'rows') {
  const query = Database.prototype.query;
  Database.prototype.query = function (this: Database, sql: string) {
    if (sql.startsWith('SELECT chunk_id AS id FROM vector_index_manifest WHERE id IN')) kill();
    return query.call(this, sql);
  } as typeof query;
}

if (at === 'line') {
  const prepare = Database.prototype.prepare;
  Database.prototype.prepare = function (this: Database, sql: string, ...more: []) {
    if (/^delete from ["`]vector_index_manifest/i.test(sql)) kill();
    return prepare.call(this, sql, ...more);
  } as typeof prepare;
}

if (at === 'list') {
  const write = fs.writeFileSync;
  fs.writeFileSync = ((file: string, ...how: [string]) => {
    if (/arra\.json\.\d+\.tmp$/.test(String(file))) { fs.writeFileSync = write; kill(); }
    return write(file, ...how);
  }) as typeof write;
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

if (at === 'between' || at === 'settings') {
  Bun.plugin({
    name: 'kill between two exchanges',
    setup(build) {
      build.onLoad({ filter: /src\/own\/change-places\.ts$/ }, ({ path: file }) => {
        const source = fs.readFileSync(file, 'utf8').replace('export function changePlaces(', 'function exchange(');
        const end = "process.kill(process.pid, 'SIGKILL');";
        const then = at === 'between' ? `exchange(a, b); ${end}` : `if (a.endsWith('.json')) ${end} exchange(a, b);`;
        return { loader: 'ts', contents: `${source}\nexport function changePlaces(a: string, b: string) { ${then} }\n` };
      });
    },
  });
}
