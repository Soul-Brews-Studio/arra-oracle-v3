import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectLegacyDataDir, formatLegacyDataDirWarning } from '../../src/config/legacy-datadir.ts';

// #3041: ~/.oracle holds the memory, ~/.arra-oracle-v2 is a fresh empty dir -> must be said out loud.
function home(legacyBytes: number, newBytes: number) {
  const h = mkdtempSync(join(tmpdir(), 'legacy-3041-'));
  mkdirSync(join(h, '.oracle'));
  mkdirSync(join(h, '.arra-oracle-v2'));
  if (legacyBytes) writeFileSync(join(h, '.oracle', 'oracle.db'), Buffer.alloc(legacyBytes));
  if (newBytes) writeFileSync(join(h, '.arra-oracle-v2', 'oracle.db'), Buffer.alloc(newBytes));
  return { h, db: join(h, '.arra-oracle-v2', 'oracle.db') };
}

test('flags a big legacy db next to an empty new dir, and names the way out', () => {
  const { h, db } = home(3 * 1024 * 1024, 0);
  const f = detectLegacyDataDir({ home: h, resolvedDbPath: db, pinned: false });
  expect(f?.legacyDir).toBe(join(h, '.oracle'));
  const text = formatLegacyDataDirWarning(f!, join(h, '.arra-oracle-v2'));
  expect(text).toContain('Nothing was moved');
  expect(text).toContain('ORACLE_DATA_DIR=' + join(h, '.oracle'));
});

test('quiet when the new dir already holds the bigger db', () => {
  const { h, db } = home(2 * 1024 * 1024, 5 * 1024 * 1024);
  expect(detectLegacyDataDir({ home: h, resolvedDbPath: db, pinned: false })).toBeNull();
});

test('quiet when the legacy db is tiny or the user pinned the dir', () => {
  const small = home(1000, 0);
  expect(detectLegacyDataDir({ home: small.h, resolvedDbPath: small.db, pinned: false })).toBeNull();
  const big = home(3 * 1024 * 1024, 0);
  expect(detectLegacyDataDir({ home: big.h, resolvedDbPath: big.db, pinned: true })).toBeNull();
});

test('never moves anything', () => {
  const { h, db } = home(3 * 1024 * 1024, 0);
  detectLegacyDataDir({ home: h, resolvedDbPath: db, pinned: false });
  expect(Bun.file(join(h, '.oracle', 'oracle.db')).size).toBe(3 * 1024 * 1024);
});
