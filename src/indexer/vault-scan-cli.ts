#!/usr/bin/env bun
/**
 * The vault scanner from a shell, read only (src/indexer/vault-scan.ts). For reviewing a machine before anything is
 * ingested, without serving arra there:
 *
 *   bun src/indexer/vault-scan-cli.ts --root /opt/Code [--root ~/.arra-oracle-v2/all-vaults] [--db PATH] [--tenant ID] [--top 40] [--json]
 *
 * It opens the database read only, only to count each project's documents and how many came from a clone.
 */
import { Database } from 'bun:sqlite';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { indexedByProject, scanVaults, type VaultReport } from './vault-scan.ts';
import { resolveDataDir } from '@/config/data-dir.ts';

const args = process.argv.slice(2);
const many = (name: string) => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] ? [args[i + 1]] : []));
const one = (name: string) => many(name)[0];

const roots = (many('root').length ? many('root') : [process.cwd()]).map((r) => path.resolve(r.replace(/^~(?=\/)/, os.homedir())));
const dbPath = one('db') ?? process.env.ORACLE_DB_PATH ?? path.join(resolveDataDir({ env: process.env, home: os.homedir() }).dir, 'oracle.db');
const top = Number(one('top') ?? 40);

let indexed = new Map<string, { total: number; noise: number }>();
if (fs.existsSync(dbPath)) {
  const db = new Database(dbPath, { readonly: true });
  try { indexed = indexedByProject(db, one('tenant')); } finally { db.close(); }
}

// --progress: one line per vault on stderr (project, .md, seconds), so a slow vault shows itself in the pane.
const scan = args.includes('--progress')
  ? scanVaults(roots, indexed, (v, ms) => process.stderr.write(`${(ms / 1000).toFixed(1).padStart(6)}s  ${String(v.files).padStart(7)} md  ${v.project}\n`))
  : scanVaults(roots, indexed);
if (args.includes('--json')) {
  console.log(JSON.stringify(scan));
} else {
  const n = (v: number) => v.toLocaleString('en-US');
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');
  const areas = (v: VaultReport) => v.areas.slice(0, 3).map((a) => `${a.area} ${n(a.files)}`).join(', ');
  const t = scan.totals;
  console.log(`vault scan  ${roots.join(' + ')}  ${n(t.vaults)} vaults  ${n(t.files)} .md  ${n(t.clones)} clones  ${n(t.links)} links out  indexed ${n(t.indexed)}, of which from clones ${n(t.noiseIndexed)} (${pct(t.noiseIndexed, t.indexed)})  ${scan.tookMs} ms`);
  console.log(`${'project'.padEnd(50)} ${'.md'.padStart(7)} ${'clones'.padStart(6)} ${'links'.padStart(5)} ${'indexed'.padStart(9)} ${'noise'.padStart(9)}  areas`);
  for (const v of scan.vaults.slice(0, top)) {
    console.log(`${v.project.slice(0, 50).padEnd(50)} ${n(v.files).padStart(7)} ${n(v.clones).padStart(6)} ${n(v.links).padStart(5)} ${n(v.indexed).padStart(9)} ${n(v.noiseIndexed).padStart(9)}  ${areas(v)}${v.truncated ? '  (cut)' : ''}`);
  }
  if (scan.vaults.length > top) console.log(`… ${n(scan.vaults.length - top)} more vaults (--top N, or --json for all)`);
  if (scan.indexOnly.length) {
    console.log(`\nindexed, but no vault under these roots (top ${Math.min(10, scan.indexOnly.length)}):`);
    for (const o of scan.indexOnly.slice(0, 10)) console.log(`  ${o.project.padEnd(48)} ${n(o.indexed).padStart(9)} ${n(o.noiseIndexed).padStart(9)}`);
  }
}
