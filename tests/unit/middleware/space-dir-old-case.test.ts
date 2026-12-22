// A directory an earlier build wrote as tenants/Blue stays readable by the space `blue` (#3388); new data goes to tenants/blue.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tenantDirSegment } from '@/middleware/space-dir.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const root = tempDir('arra-space-dir-');

test('a file under the old-case directory is found; a space with no file yet gets the lowercased directory', () => {
  fs.mkdirSync(path.join(root, 'Blue'));
  fs.writeFileSync(path.join(root, 'Blue', 'custom-menu.json'), '[]');
  const segment = tenantDirSegment(root, 'blue', 'custom-menu.json');
  expect(fs.existsSync(path.join(root, segment, 'custom-menu.json'))).toBe(true);
  expect(tenantDirSegment(root, 'cedar', 'custom-menu.json')).toBe('cedar');
  expect(tenantDirSegment(path.join(root, 'missing'), 'cedar', 'custom-menu.json')).toBe('cedar');
});
