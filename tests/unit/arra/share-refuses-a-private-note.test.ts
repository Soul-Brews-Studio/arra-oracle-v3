// arra share file=: a psi note of a private space goes into no vault, for no space: a vault is a shared git repo, so not for its own either.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { setEnv } from '@tests/_support/env-undo.ts';
import { makeNode, vaultText } from './_confine-kit.ts';

test('a file with a row of a private space is refused, and nothing of it reaches the vault', async () => {
  const n = await makeNode();
  const undo = setEnv({ ORACLE_REPO_ROOT: n.notes, GHQ_ROOT: n.notes, ORACLE_PRIVATE_SPACES: 'relic' });
  try {
    const { sqlite } = await import('@/db/index.ts');
    const { shareToVault } = await import('@/arra/vault.ts');
    const { runWithTenant } = await import('@/middleware/tenant.ts');
    fs.writeFileSync(path.join(n.notes, 'ψ/memory/theirs.md'), 'text of a private space');
    sqlite.run(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by) VALUES ('p', 'relic', 'learning', 'ψ/memory/theirs.md', '[]', 1, 1, 1, 'oracle_learn')`);
    const share = () => shareToVault(sqlite, { file: path.join(n.notes, 'ψ/memory/theirs.md'), vault: 'org' });
    expect(share).toThrow('nothing was read');
    expect(vaultText(n.vault)).not.toContain('text of a private space');
    expect(shareToVault(sqlite, { file: n.note, vault: 'org' }).created).toBe(true);
    expect(() => runWithTenant('relic', share)).toThrow('private space');
    expect(vaultText(n.vault)).not.toContain('text of a private space');
  } finally { undo(); }
});
