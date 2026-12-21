#!/usr/bin/env bun
/**
 * The vault scanner from a shell, read only (src/indexer/vault-scan.ts). For reviewing a machine before anything is
 * ingested, without serving arra there:
 *
 *   bun src/indexer/vault-scan-cli.ts --root /opt/Code [--db ~/.arra-oracle-v2/oracle.db] [--tenant default] [--top 40] [--json]
 *
 * It opens the database read only, only to count the documents each project already has.
 */
import { Database } from 'bun:sqlite';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { indexedByProject, scanVaults, type VaultReport } from './vault-scan.ts';

function arg(name: string): string | undefined {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
}

const root = path.resolve(arg('root') ?? process.cwd());
const dbPath = arg('db') ?? process.env.ORACLE_DB_PATH ?? path.join(os.homedir(), '.arra-oracle-v2', 'oracle.db');
const top = Number(arg('top') ?? 40);
const json = process.argv.includes('--json');

let indexed = new Map<string, number>();
if (fs.existsSync(dbPath)) {
  const db = new Database(dbPath, { readonly: true });
  try { indexed = indexedByProject(db, arg('tenant')); } finally { db.close(); }
}

const scan = scanVaults(root, indexed);
if (json) {
  console.log(JSON.stringify(scan));
} else {
  const n = (v: number) => v.toLocaleString('en-US');
  const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');
  const areas = (v: VaultReport) => v.areas.slice(0, 4).map((a) => `${a.area}${a.noise ? '!' : ''} ${n(a.files)}`).join(', ');
  console.log(`vault scan  ${scan.root}  ${n(scan.totals.vaults)} vaults  ${n(scan.totals.files)} .md  ${mb(scan.totals.bytes)}  noise ${n(scan.totals.noiseFiles)} (${pct(scan.totals.noiseFiles, scan.totals.files)})  indexed ${n(scan.totals.indexed)}  ${scan.tookMs} ms`);
  console.log(`${'project'.padEnd(52)} ${'files'.padStart(8)} ${'noise'.padStart(8)} ${'indexed'.padStart(9)}  areas (! = noise)`);
  for (const v of scan.vaults.slice(0, top)) {
    console.log(`${v.project.slice(0, 52).padEnd(52)} ${n(v.files).padStart(8)} ${n(v.noiseFiles).padStart(8)} ${n(v.indexed).padStart(9)}  ${areas(v)}${v.truncated ? '  (cut)' : ''}`);
  }
  if (scan.vaults.length > top) console.log(`… ${n(scan.vaults.length - top)} more vaults (--top N, or --json for all)`);
}
