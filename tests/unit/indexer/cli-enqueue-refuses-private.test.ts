// #3383: `arra-indexer enqueue <private doc>` refuses with a reason and queues nothing.
import { expect, test } from 'bun:test';
import { cmdEnqueue } from '@/indexer/arra-indexer.ts';
import { jobCount, MODELS, usePrivateKit } from './_private-kit.ts';

const kit = usePrivateKit('cli');
const run = (docId: string) => {
  const out: string[] = []; const err: string[] = [];
  const code = cmdEnqueue({ db: kit.sqlite, models: MODELS, out: (s) => out.push(s), err: (s) => err.push(s) }, { positional: [docId], flags: {} } as never);
  return { code, out: out.join(''), err: err.join('') };
};

test('private doc: exit 1 naming the private space, no job; public doc: queued', () => {
  const priv = run('priv1');
  expect(priv.code).toBe(1);
  expect(priv.err).toContain('private space');
  expect(jobCount(kit.sqlite)).toBe(0);
  expect(run('pub1').code).toBe(0);
  expect(jobCount(kit.sqlite)).toBe(2);
});
