import { t } from 'elysia';
import { startIngest } from '@/indexer/vault-ingest.ts';
import { activeTenantId, validateTenantToken, DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { isPrivateSpace, PRIVATE_SPACE_REFUSAL } from '@/middleware/private-spaces.ts';
import { notOwnProject, ownsProject } from '@/indexer/own-projects.ts';
import { indexRunDenied } from '@/server/index-run-rule.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { ensureDefaultTenant, normalizeTenantId, spaceIsActive, spaceRows } from '../tenants/model.ts';
import { route } from '../route.ts';
import { scanRoots } from './vaults.ts';

/**
 * Ingest the own notes of the vaults picked on the ψ Vaults page, into one space. The picks are project names the scan
 * found under this server's roots (never a path from the caller). Runs in the background: poll GET /api/indexer/vaults/ingest/:id.
 * Guarded like the other indexer write routes (the API key); one ingest at a time (409). A named space picks only its own
 * projects (src/indexer/own-projects.ts) and shows its own token; an admin picks any, and only an admin picks for the default space.
 */
export default route('POST /api/indexer/vaults/ingest', (app, path) => app.post(path, async ({ body, set, request }) => {
  const active = activeTenantId();
  const asked = body.space?.trim() || active;
  const named = normalizeTenantId(asked);
  const space = named && canonicalSpaceId(named); // one spelling per space (#3388): the job is recorded under the id its caller polls with
  if (!space) { set.status = 400; return { ok: false, error: `Not a valid space name: ${asked}` }; }
  // A space named in the BODY is a write the tenant header never vouched for: it shows that space's token, and a private
  // space takes no vault notes whatever the token (#3374).
  if (isPrivateSpace(space)) { set.status = 403; return { ok: false, error: PRIVATE_SPACE_REFUSAL(space) }; }
  if (space !== active) {
    try { validateTenantToken(request.headers, space); } catch (e) { set.status = 400; return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
  }
  // An index run is an admin's, or a named space's own with that space's token (src/server/index-run-rule.ts).
  const denied = indexRunDenied(request, space);
  if (denied) { set.status = denied.status; return { ok: false, error: denied.error }; }
  // #3388: a named space takes only its own projects; any project is an admin's pick. Asked before
  // the scan, so the answer is the same whether or not such a vault exists here.
  // The name is asked here; where the vault really is (a ψ that is a link into another's) is asked after the scan (startIngest).
  const ownOnly = space !== DEFAULT_TENANT_ID && storeAdminDenied(request) !== null;
  if (ownOnly) {
    const notOwn = [...new Set(body.projects)].filter((project) => !ownsProject(project, space));
    if (notOwn.length) { set.status = 403; return { ok: false, error: notOwnProject(space), notOwn }; }
  }
  ensureDefaultTenant();
  // A disable follows the space (#3388): one stored spelling of its id that is not active refuses the ingest, whatever the others say.
  if (!spaceIsActive(spaceRows(space))) { set.status = 400; return { ok: false, error: `Unknown space: ${space}` }; }

  const started = await startIngest({ projects: body.projects, space, roots: scanRoots(), tenant: space === DEFAULT_TENANT_ID ? undefined : space, ownOnly });
  if (!started.ok) { set.status = started.status; const { status: _s, ...rest } = started; return rest; }
  return { ok: true, job: started.job };
}, {
  body: t.Object({ projects: t.Array(t.String(), { maxItems: 2000 }), space: t.Optional(t.String()) }),
  detail: { tags: ['indexer'], menu: { group: 'hidden' }, summary: 'Ingest the own notes of picked vaults (by project name) into a space, as a background job' },
}));
