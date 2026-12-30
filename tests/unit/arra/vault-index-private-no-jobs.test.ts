// #3383: syncing a vault into a private space writes the notes (keyword-searchable) and queues no vector job.
import { expect, test } from 'bun:test';
import { indexVaultFiles } from '@/arra/vault-index.ts';
import { jobCount, MODELS, usePrivateKit } from '../indexer/_private-kit.ts';

const kit = usePrivateKit('vault');
const files = [{ rel: 'ψ/memory/shared/a.md', content: '# Alpha\nwombat private note' }];

test('tenantId relic: added, not queued; default space: queued', () => {
  const priv = indexVaultFiles(kit.sqlite, 'v1', files, { models: MODELS, tenantId: 'relic' });
  expect(priv).toMatchObject({ added: 1, queued: 0 });
  expect(jobCount(kit.sqlite)).toBe(0);
  // other words: a file with the text of a private note is not indexed for everybody
  const pub = indexVaultFiles(kit.sqlite, 'v2', [{ rel: files[0]!.rel, content: '# Alpha\nwombat open note' }], { models: MODELS });
  expect(pub.queued).toBe(2);
});
