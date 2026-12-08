import { describe, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runGate } from '../../../scripts/plugin-split-gate.ts';
import { entryProblems, indexProblems } from '../../../scripts/plugin-split-gate-index.ts';
import { find, MANIFEST, plugin } from './fixture.ts';

const GOOD = { name: 'sample', repo: 'Soul-Brews-Studio/arra-sample', provides: ['api', 'mcp', 'menu', 'page'], description: 'A sample plugin.', minArra: '26.12.9' };

describe('entry shape (the rules of arra-plugins/check.ts)', () => {
  test('a good entry has no problems', () => expect(entryProblems(GOOD)).toEqual([]));

  test.each([
    ['name', { name: 'Bad_Name' }, 'name must match'],
    ['repo', { repo: 'no-slash' }, 'repo must be owner/repo'],
    ['provides empty', { provides: [] }, 'non-empty list'],
    ['provides unknown', { provides: ['api', 'wasm'] }, 'unknown provides "wasm"'],
    ['description empty', { description: '  ' }, 'description must be 1-500'],
    ['description long', { description: 'x'.repeat(501) }, 'description must be 1-500'],
    ['minArra', { minArra: 26 }, 'minArra must be text'],
    ['extra key', { homepage: 'x' }, 'unknown field homepage'],
  ])('%s is refused', (_n, patch, text) => {
    expect(entryProblems({ ...GOOD, ...patch }).join(';')).toContain(text);
  });
});

describe('entry against the manifest and the list', () => {
  test('provides must equal what the manifest provides (api, mcp, menu, page for the fixture)', () => {
    expect(indexProblems(GOOD, MANIFEST)).toEqual([]);
    expect(indexProblems({ ...GOOD, provides: ['api'] }, MANIFEST).join(';')).toContain('manifest provides [api,mcp,menu,page]');
  });

  test('a whole index file: the entry is found by name, the list must be sorted and the name unique', () => {
    const other = { ...GOOD, name: 'aaa', repo: 'Soul-Brews-Studio/arra-aaa' };
    expect(indexProblems({ version: 1, plugins: [other, GOOD] }, MANIFEST)).toEqual([]);
    expect(indexProblems({ version: 1, plugins: [GOOD, other] }, MANIFEST)).toContain('plugins must be sorted by name');
    expect(indexProblems({ version: 1, plugins: [other] }, MANIFEST)).toEqual(['no index entry named sample']);
    expect(indexProblems({ version: 1, plugins: [GOOD, GOOD] }, MANIFEST).join(';')).toContain('listed twice');
  });

  test('a bare entry for another plugin is refused', () => {
    expect(indexProblems({ ...GOOD, name: 'other' }, MANIFEST).join(';')).toContain('is not the manifest name');
  });
});

describe('--index through the gate', () => {
  const file = (data: unknown) => { const p = join(mkdtempSync(join(tmpdir(), 'gate-index-')), 'index.json'); writeFileSync(p, JSON.stringify(data)); return p; };

  test('a good entry passes, a bad one fails the gate, a missing file fails the check', async () => {
    const dir = plugin();
    expect(find((await runGate({ dir, index: file(GOOD) })).checks, 'index').level).toBe('ok');
    const bad = await runGate({ dir, index: file({ ...GOOD, repo: 'x' }) });
    expect(bad.ok).toBe(false);
    expect(find(bad.checks, 'index').detail).toContain('repo must be owner/repo');
    expect(find((await runGate({ dir, index: '/nonexistent/index.json' })).checks, 'index').level).toBe('fail');
  });
});
