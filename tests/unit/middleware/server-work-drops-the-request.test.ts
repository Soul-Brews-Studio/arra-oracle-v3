// What inNoSpace takes from work a request starts, and what it leaves: marks that only forbid stay, so a caller gains nothing by starting it.
import { afterAll, expect, test } from 'bun:test';
import { currentCaller, withCaller } from '@/mcp/caller.ts';
import { callerMayWrite, withWriteAccess } from '@/mcp/write-access.ts';
import { currentDbRequestId, runWithDbRequestContext } from '@/middleware/db-context.ts';
import { privateTokenAccepted, runAsOpenedPrivateSpace } from '@/middleware/private-token-mark.ts';
import { inNoSpace, workSpace } from '@/middleware/server-work.ts';
import { allSpacesActive, currentTenantId, runWithTenant } from '@/middleware/tenant.ts';
import { inAllSpaces } from '@tests/_support/in-all-spaces.ts';
import { setEnv } from '@tests/_support/env-undo.ts';

const undo = setEnv({ ORACLE_PRIVATE_SPACES: 'relic', ORACLE_TENANT_TOKENS: 'relic=relic-t' });
afterAll(undo);

test('the space, and the all-spaces read', async () => {
  expect(runWithTenant('cedar', () => inNoSpace(currentTenantId))).toBeUndefined();
  expect(await inAllSpaces(async () => [workSpace(), inNoSpace(() => [workSpace(), allSpacesActive()])])).toEqual(['*', ['', false]]);
});

test('the proof of a private space\'s token: later work that enters the space by itself has not shown it', () => {
  const opened = () => runWithTenant('relic', () => privateTokenAccepted('relic'));
  expect(runAsOpenedPrivateSpace('relic', 'relic-t', () => [opened(), inNoSpace(opened)])).toEqual([true, false]);
});

test('the request id and the name of the MCP caller', () => {
  const extra = { authInfo: { clientId: 'member:x', scopes: [], token: 't', extra: { tenant: 'cedar', scope: 'read', name: 'X' } } } as never;
  expect(runWithDbRequestContext('req-1', () => [currentDbRequestId(), inNoSpace(currentDbRequestId)])).toEqual(['req-1', undefined]);
  expect(withCaller(extra, () => [typeof currentCaller(), inNoSpace(currentCaller)])).toEqual(['string', undefined]);
});

test('the read-only mark stays', () => {
  expect(withWriteAccess(false, () => inNoSpace(callerMayWrite))).toBe(false);
  expect(inNoSpace(callerMayWrite)).toBe(true);
});
