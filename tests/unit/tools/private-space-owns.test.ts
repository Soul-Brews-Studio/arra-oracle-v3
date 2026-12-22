// privateSpaceOwns: by a folder, a project, a row, with and without the file on disk; the server's own ψ stays the default space's.
import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { privateSpaceOwns } from '@/tools/file-owner.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic,cedar' });
afterAll(undo);
const ghq = fs.realpathSync(tempDir('zz-owns-')), home = join(ghq, 'github.com/acme/relic');
const put = (file: string) => { fs.mkdirSync(join(file, '..'), { recursive: true }); fs.writeFileSync(file, 'x'); return file; };
const db = new Database(':memory:');
db.run('CREATE TABLE oracle_documents (source_file TEXT, tenant_id TEXT)');
db.run("INSERT INTO oracle_documents VALUES ('ψ/memory/Row.md', 'RELIC'), ('ψ/memory/open.md', 'acme'), ('ψ/memory/open.md', NULL)");
const owns = (input: string, real: string | null, caller?: string, root = ghq) => privateSpaceOwns(db, input, real, [root, ghq], caller);

test.each(['ψ/tenants/relic/x.md', 'ψ//tenants/./RELIC/x.md', 'github.com/acme/relic/ψ/x.md', 'ψ/memory/Row.md', 'ψ/memory//row.md', 'ψ\\memory\\row.md'])('%s, with no file on disk: a private space owns it', (input) => {
  expect(owns(input, null, 'default')).toBe(true);
  expect(owns(input, null, undefined)).toBe(true);
  expect(owns(input, null, 'cedar')).toBe(true);
  expect(owns(input, null, 'relic')).toBe(false);
});

test('a file in the folder of a private space, named another way', () => {
  const file = put(join(ghq, 'ψ/tenants/relic/note.md'));
  fs.symlinkSync(join(ghq, 'ψ/tenants/relic'), join(ghq, 'ψ/alias'));
  expect(owns('ψ/alias/note.md', file, 'default')).toBe(true);
  expect(owns('ψ/alias/note.md', file, 'relic')).toBe(false);
});

test("a note nobody private has, and every note in the server's own ψ, whatever repository that lies in", () => {
  expect(owns('ψ/memory/open.md', null, 'default')).toBe(false);
  const file = put(join(home, 'ψ/memory/mine.md'));
  expect(owns('ψ/memory/mine.md', file, 'default', home)).toBe(false);
  expect(owns('github.com/acme/relic/ψ/memory/mine.md', file, 'default')).toBe(true);
});
