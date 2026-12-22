/**
 * No file but the door's own opens LanceDB or names the private root (#3436). The door: lance-store.ts and lance-change.ts
 * (behind private-store.ts), and adapters/lancedb.ts, which refuses the private root by itself. Every code file outside
 * tests/ is read. A list that finds nothing fails too: a broken scan must not pass.
 */
import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';

const ROOT = join(import.meta.dir, '..', '..');

const RULES = {
  lancedb: {
    means: /@lancedb\//,
    must: ['src/vector/adapters/lancedb.ts', 'src/vector/lance-change.ts', 'src/vector/lance-store.ts'],
    may: [],
  },
  privateRoot: {
    means: /privateVectorRoot|PRIVATE_VECTOR_ROOT|lanceStoreInPrivateRoot|private-vectors['"`/]|['"`/]private-vectors/,
    must: ['src/vector/private-root.ts', 'src/vector/private-store.ts', 'src/vector/private-vector-space.ts'],
    // Paths only, nothing is opened with LanceDB: the export's skip list, the job's list and error note, backup and restore.
    may: ['src/cli/data/plan.ts', 'src/cli/private-store/backup.ts', 'src/cli/private-store/place.ts', 'src/cli/private-store/removal-mark.ts', 'src/cli/private-store/restore.ts', 'src/vector/lance-store.ts', 'src/vector/private-last-error.ts', 'src/vector/private-todo.ts'],
  },
};

/** The code files of a git tree, tracked or not, without tests/. */
function sources(root: string): string[] {
  return [...new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n'))]
    .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !file.startsWith('tests/'));
}

/** What is wrong in a tree: files outside the door, and files the list should have found and did not. */
function faults(root: string, { means, must, may }: { means: RegExp; must: string[]; may: string[] }) {
  const found = sources(root).filter((file) => { try { return means.test(readFileSync(join(root, file), 'utf8')); } catch { return false; } });
  return { outside: found.filter((file) => !must.includes(file) && !may.includes(file)).sort(), unseen: must.filter((file) => !found.includes(file)) };
}

test.each(Object.entries(RULES))('%s: only the door', (_name, rule) => {
  expect(faults(ROOT, rule)).toEqual({ outside: [], unseen: [] });
});

test.each([
  ['lancedb', 'src/routes/planted.ts', "const lance = await import('@lancedb/lancedb');"],
  ['lancedb', 'packages/made-up/planted.mjs', "import { connect } from '@lancedb/lancedb';"],
  ['privateRoot', 'src/tools/planted.ts', "const at = join(dataDir, 'private-vectors', space);"],
  ['privateRoot', 'src/routes/planted.ts', "import { privateVectorRoot as r } from '@/vector/private-vector-space.ts';"],
] as const)('a planted %s file is reported: %s', (name, file, text) => {
  const root = tempDir('one-door-');
  execFileSync('git', ['init', '-q'], { cwd: root });
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
  const rule = RULES[name];
  expect(faults(root, rule)).toEqual({ outside: [file], unseen: rule.must });
});
