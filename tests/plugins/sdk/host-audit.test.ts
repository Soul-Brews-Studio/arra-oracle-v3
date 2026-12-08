/** host.audit.write (#3153): a row in core's audit_log, whose `who` a plugin cannot choose. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHostAudit, MAX_AUDIT_WHAT } from '@/plugins/sdk/audit.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
const rows = () => env.dbMod.sqlite.prepare('SELECT id, who, what, "when" AS at, request_id AS requestId FROM audit_log ORDER BY id').all() as Array<{ id: number; who: string; what: string; at: number; requestId: string | null }>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => env.close());

describe('host.audit.write', () => {
  test('an object is stored as JSON, who is plugin:<name>, the id comes back', async () => {
    const before = Date.now();
    const result = await createHostAudit('memory-tiers').write({ what: { type: 'memory_consolidation.approve', who: 'nat', oldId: 'a', newId: 'b' }, requestId: 'req-9' });
    const [row] = rows();
    expect(result).toEqual({ id: row.id });
    expect(row.who).toBe('plugin:memory-tiers');
    expect(JSON.parse(row.what)).toEqual({ type: 'memory_consolidation.approve', who: 'nat', oldId: 'a', newId: 'b' });
    expect(row.requestId).toBe('req-9');
    expect(row.at).toBeGreaterThanOrEqual(before);
  });

  test('a string is stored as it is; a plugin cannot pass a who of its own', async () => {
    await createHostAudit('other').write({ what: 'plain', who: 'core' } as never);
    const row = rows().at(-1)!;
    expect(row).toMatchObject({ who: 'plugin:other', what: 'plain', requestId: null });
  });

  test('it is the row core\'s own readers see (audit-read.ts), newest last', async () => {
    const { auditLog } = await import('@/storage/audit-log.ts');
    const count = env.dbMod.db.select().from(auditLog).all().length;
    expect(count).toBe(rows().length);
    expect(count).toBe(2);
  });

  test('nothing, or more than the limit, is refused and writes nothing', async () => {
    const audit = createHostAudit('p');
    const before = rows().length;
    await expect(audit.write({ what: '' })).rejects.toThrow('needs a non-empty "what"');
    await expect(audit.write({} as never)).rejects.toThrow('needs a non-empty "what"');
    await expect(audit.write({ what: 'x'.repeat(MAX_AUDIT_WHAT + 1) })).rejects.toThrow('the limit is 16384');
    expect(rows().length).toBe(before);
  });
});
