import { expect, test } from 'bun:test';
import { resolveDataDir } from '@/config/data-dir.ts';

test('ORACLE_DATA_DIR (trimmed) wins over the home default', () => {
  expect(resolveDataDir({ env: { ORACLE_DATA_DIR: '  /tmp/somewhere  ' }, home: '/h' })).toEqual({ dir: '/tmp/somewhere', source: 'env' });
});

test('a blank ORACLE_DATA_DIR is not set', () => {
  expect(resolveDataDir({ env: { ORACLE_DATA_DIR: '   ' }, home: '/h' }).source).toBe('v2-default');
});
