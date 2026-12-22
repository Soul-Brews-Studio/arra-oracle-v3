// A tier's `tool` and its description reach every space's agents (#3432), so on the server's own mount a request that
// adds or changes one needs a store admin (src/server/store-admin.ts). Every other tier edit stays as it was, and so does
// Studio's unchanged round trip.
//
// The check runs INSIDE the two write routes, which already hold their parsed request. It must not be a hook that takes the
// parsed request from Elysia's context: Elysia then parses the request of EVERY route in the composed app, and POST /mcp
// found its request already read and answered "Parse error" to every client.
import { denyStoreAdmin } from '@/server/store-admin-gate.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { publishesTool } from '@/tiers/tools.ts';
import type { Tier } from '@/tiers/types.ts';

/** Set on the server's mount. Absent (the in-process calls of the MCP tier tools): src/mcp/member-policy.ts judges the caller. */
export type ToolAdminOptions = { toolAdmin?: { env?: Record<string, string | undefined> } };
type Answer = Parameters<typeof denyStoreAdmin>[1];

/** The refusal for a caller who is not an admin and would add or change a tier's tool; null lets the request on. */
export function toolAdminRefusal(options: ToolAdminOptions, request: Request, set: Answer, next: Tier[], now: Tier[]): { error: string } | null {
  if (!options.toolAdmin || !publishesTool(next, now)) return null;
  const denied = storeAdminDenied(request, options.toolAdmin.env ?? process.env);
  return denied ? denyStoreAdmin(request, set, denied) : null;
}
