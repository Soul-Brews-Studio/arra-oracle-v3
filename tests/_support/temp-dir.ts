// Temp dirs for tests that are removed when the test file ends, also when a test fails.
//
//   const root = tempDir('arra-thing-');          // a new dir under os.tmpdir(), like mkdtempSync
//   removeAtEnd(path.join(tmpdir(), 'made-by-the-code-under-test'));   // a path this file did not make itself
//
// The removal is not here: tests/preload-temp-dirs.ts (a bunfig.toml preload) registers one afterAll for every test
// file, and bun runs it after the file's own afterAll hooks, so a server or child the file stops there is gone first.
// It must be a preload: an afterAll registered from this module would belong to whatever was running when the module
// was first imported, and a kit that is imported inside a beforeAll or a test would lose its dir right after it.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const KEY = Symbol.for('arra.tests.temp-dirs');
const scope = globalThis as unknown as Record<symbol, string[] | undefined>;
const made = (): string[] => (scope[KEY] ??= []);

/** A new dir under os.tmpdir() (or under `parent`), removed when the test file ends. */
export function tempDir(prefix: string, parent: string = tmpdir()): string {
  return removeAtEnd(mkdtempSync(join(parent, prefix)));
}

/** Remove this file or dir when the test file ends. Returns the path. */
export function removeAtEnd(target: string): string {
  made().push(target);
  return target;
}

/** Remove everything registered so far. The preload calls it; a test may call it sooner. Never throws. */
export function removeTempDirs(): void {
  for (const target of made().splice(0).reverse()) {
    try { rmSync(target, { recursive: true, force: true }); } catch { /* a leftover is not a test failure */ }
  }
}
