import { route } from '../route.ts';
import { NO_DEPS, type DaemonApiDeps } from './deps.ts';

export default route('GET /events', (app, path, deps: DaemonApiDeps = NO_DEPS) => app.get(path, ({ set }) => {
  set.headers['Content-Type'] = 'text/event-stream';
  set.headers['Cache-Control'] = 'no-cache';
  set.headers['Connection'] = 'keep-alive';

  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let aborted = false;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let unsubscribe = () => {};

      const writeSSE = (event: string, data: string) => {
        if (aborted) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${data}\n\n`));
        } catch {
          aborted = true;
        }
      };

      unsubscribe = deps.subscribe((ev) => {
        writeSSE(ev.type, JSON.stringify(ev));
      });

      cleanup = () => {
        if (aborted) return;
        aborted = true;
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        unsubscribe();
        try { controller.close(); } catch { /* already closed */ }
      };

      // Heartbeat to keep the connection alive AND to notice shutdown.
      heartbeatTimer = setInterval(() => {
        if (deps.isShuttingDown()) {
          cleanup();
          return;
        }
        writeSSE('heartbeat', '{}');
      }, 15_000);
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
}));
