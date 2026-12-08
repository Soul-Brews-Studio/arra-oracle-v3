/** Each #3153 member is there only when host.needs names it (documents.bumpUsage is covered in host-documents-bump-usage). */
import { describe, expect, test } from 'bun:test';
import { createHost } from '@/plugins/sdk/host.ts';
import { NEEDS, SDK_FEATURES } from '@/plugins/sdk/version.ts';

const make = (needs: string[], write: string[] = []) => createHost({ name: 'p', version: '1', dir: '/p', config: {}, host: { needs, write } });
const members = (needs: string[]) => Object.keys(make(needs)).filter((k) => !['sdk', 'plugin', 'config', 'log'].includes(k));

describe('host.needs gates the new members', () => {
  test('nothing asked, nothing there', () => { expect(members([])).toEqual([]); });

  test.each(['vector', 'entities', 'audit', 'llm', 'indexing'])('%s is there when named and only then', (name) => {
    expect(members([name])).toEqual([name]);
    expect(members(NEEDS.filter((n) => n !== name && !n.startsWith('documents')))).not.toContain(name);
    expect(SDK_FEATURES).toContain(name);
  });

  test('the SDK reports the new calls as features', () => {
    for (const name of ['documents.bumpUsage', 'vector', 'entities', 'audit', 'llm', 'indexing']) expect(make([]).sdk.has(name)).toBe(true);
  });
});
