import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from '../../../scripts/plugin-split-gate.ts';
import { lines, plugin } from './fixture.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const gate = (...args: string[]) => {
  const p = Bun.spawnSync(['bun', 'scripts/plugin-split-gate.ts', ...args], { cwd: join(import.meta.dir, '..', '..', '..'), env: { ...process.env }, stdout: 'pipe', stderr: 'pipe' });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
};

test('exit 0 and "gate: ok" for a good plugin, with --old read from a file', () => {
  const old = join(tempDir('gate-old-'), 'old.json');
  writeFileSync(old, JSON.stringify({ urls: ['GET /api/sample'], tools: ['oracle_sample'] }));
  const r = gate(plugin(), '--old', old);
  expect(r.code).toBe(0);
  expect(r.out).toContain('gate: ok');
  expect(r.out).toContain('1 old URLs and 1 old tools are served');
});

test('exit 1 and a FAIL line when a check fails, and --json carries the same verdict', () => {
  const dir = plugin({ files: { 'big.ts': lines(300) } });
  const r = gate(dir);
  expect(r.code).toBe(1);
  expect(r.out).toContain('FAIL size');
  const j = JSON.parse(gate(dir, '--json').out);
  expect(j.ok).toBe(false);
  expect(j.checks.find((c: any) => c.name === 'size').level).toBe('fail');
});

test('exit 2 with a usage line when no folder or an unknown flag is given', () => {
  expect(gate().code).toBe(2);
  expect(gate().err).toContain('usage:');
  expect(gate(plugin(), '--nope').err).toContain('unknown argument --nope');
});

test('parseArgs collects repeated --url and --tool and the short flags', () => {
  expect(parseArgs(['d', '-u', 'GET /a', '--url', '/b', '-t', 'x', '--tool', 'y', '--max-lines', '99', '--index', 'i.json'])).toMatchObject({
    dir: 'd', urls: ['GET /a', '/b'], tools: ['x', 'y'], maxLines: 99, index: 'i.json', json: false });
});
