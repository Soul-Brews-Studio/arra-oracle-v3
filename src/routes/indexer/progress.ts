import { DB_PATH } from '@/config.ts';
import { Database } from 'bun:sqlite';
import { route } from '../route.ts';
import { withBusyTimeout } from '@/db/busy-timeout.ts';
import { indexingVisible } from '@/indexer/status.ts';
import { activeTenantId, allSpacesActive } from '@/middleware/tenant.ts';

export default route('GET /api/indexer/progress', (app, path) => app.get(path, async ({ set }) => {
  set.headers['Content-Type'] = 'text/event-stream';
  set.headers['Cache-Control'] = 'no-cache';
  set.headers['Connection'] = 'keep-alive';

  const encoder = new TextEncoder();
  // Read the caller's space now: the stream below runs after the handler returns.
  const viewer = activeTenantId(), all = allSpacesActive();

  return new Response(
    new ReadableStream({
      async start(controller) {
        let sqlite: Database | undefined;
        try {
          sqlite = withBusyTimeout(new Database(DB_PATH, { readonly: true }));
        } catch {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status: 'idle', current: 0, total: 0 })}\n\n`));
          controller.close();
          return;
        }
        let done = false;

        while (!done) {
          try {
            const row = sqlite.prepare(
              'SELECT is_indexing, progress_current, progress_total, error, started_at, completed_at, tenant_id FROM indexing_status WHERE id = 1'
            ).get() as {
              is_indexing: number;
              progress_current: number;
              progress_total: number;
              error: string | null;
              started_at: number | null;
              completed_at: number | null;
              tenant_id: string | null;
            } | null;

            // Another space's run is not this space's to watch (#3388): it reads as idle.
            if (!row || !indexingVisible(row.tenant_id, viewer, all)) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status: 'idle', current: 0, total: 0 })}\n\n`));
              done = true;
              break;
            }

            const elapsed = row.started_at ? (Date.now() - row.started_at) / 1000 : 0;
            const docsPerSec = elapsed > 0 && row.progress_current > 0
              ? (row.progress_current / elapsed).toFixed(1)
              : '0';
            const remaining = row.progress_total - row.progress_current;
            const eta = Number(docsPerSec) > 0 ? Math.ceil(remaining / Number(docsPerSec)) : 0;

            const status = row.error
              ? 'error'
              : row.is_indexing
                ? 'indexing'
                : row.progress_current >= row.progress_total && row.progress_total > 0
                  ? 'completed'
                  : 'idle';

            const payload = {
              status,
              current: row.progress_current,
              total: row.progress_total,
              docsPerSec,
              eta,
              error: row.error,
            };

            controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));

            if (status === 'completed' || status === 'error' || status === 'idle') {
              done = true;
              break;
            }

            await new Promise(r => setTimeout(r, 500));
          } catch {
            // A database from before migration 0062 has no tenant_id: it shows no run to anyone (never another space's).
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status: 'idle', current: 0, total: 0 })}\n\n`));
            done = true;
          }
        }

        sqlite.close();
        controller.close();
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } }
  );
}, {
  detail: {
    tags: ['indexer'],
    summary: 'SSE stream of indexing progress',
  },
}));
