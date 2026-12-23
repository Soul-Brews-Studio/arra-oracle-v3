/** POST /api/arra/hub: one entry point for the MCP arra_hub tool, { action, ...args } → hubAction. */
import { route } from '../route.ts';
import { isReadAction } from '@/arra/read-actions.ts';
import { denied, failed, lookAroundRefusal, writeRefusal } from './guard.ts';
import { hubAction } from './hub-actions.ts';

export default route('POST /api/arra/hub', (app, path) => app.post(path, async ({ body, set, request }) => {
  const { action, ...args } = (body ?? {}) as Record<string, any>;
  const refused = action === 'discover' ? lookAroundRefusal(request) : isReadAction('hub', body) ? null : writeRefusal(request);
  if (refused) return denied(set, refused.status, refused.error);
  try { return await hubAction(String(action), args); } catch (error) { return failed(set, error); }
}, { detail: { tags: ['arra'], summary: 'MCP arra_hub dispatch' } }));
