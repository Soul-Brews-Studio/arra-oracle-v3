import { t } from 'elysia';
import { route } from '../route.ts';

// The Studio header's live/offline chip asks this every few seconds. It used to ask GET /api/stats, which counts
// documents and probes the vector stores: every ping did real work on the one server thread, and when the server
// was busy the chip's 2 s timeout fired and it said "offline" (2026-12-07). This answers without touching anything.
export default route('GET /api/ping', (app, path) => app.get(path, () => ({ ok: true as const }), {
  response: t.Object({ ok: t.Literal(true) }),
  detail: {
    tags: ['health'],
    summary: 'Liveness ping',
    description: 'Answers { ok: true } without reading the database or the vector stores. For status chips.',
  },
}));
