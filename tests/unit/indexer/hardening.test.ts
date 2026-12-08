import { describe, expect, test } from 'bun:test';
import os from 'node:os';
import path from 'node:path';
import { getAllMarkdownFiles } from '@/indexer/collectors.ts';

describe('indexer filesystem hardening', () => {
  test('treats missing scan roots as empty instead of throwing', () => {
    const missing = path.join(os.tmpdir(), `arra-indexer-missing-${Date.now()}`);

    expect(getAllMarkdownFiles(missing)).toEqual([]);
  });
});
