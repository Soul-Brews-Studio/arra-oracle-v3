// tenantPathOwner: the space a ψ/tenants/<id>/ path names is found under any spelling a file system may fold to the
// same folder: case, and Unicode compatibility forms of the letters.
import { expect, test } from 'bun:test';
import { tenantPathOwner } from '@/tools/read-owner.ts';

test.each([
  'ψ/tenants/cedar/x.md', 'ψ/TENANTS/Cedar/x.md', 'Ψ/tenants/cedar/x.md', 'ψ/tenant\u017f/cedar/x.md', 'ψ/TENANT\u017f/CEDAR/x.md',
  'ψ/\uff54enants/cedar/x.md', 'ψ/tenants/\uff43edar/x.md', 'ψ/./tenants//cedar/x.md', 'a/b/ψ/tenants/cedar/x.md',
])('spelling %# names the space', (file) => {
  expect(tenantPathOwner(file)).toBe('cedar');
});

test.each(['ψ/memory/tenants.md', 'tenants/cedar/x.md', 'ψ/memory/learnings/x.md', 'ψ/tenantz/cedar/x.md'])('path %# names no space', (file) => {
  expect(tenantPathOwner(file)).toBeNull();
});
