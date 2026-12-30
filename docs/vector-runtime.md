# Vector runtime mode

Arra keeps an FTS5 floor: `/api/search` always runs the local SQLite FTS leg, even when the vector layer is disabled. Vector failures must degrade to FTS5 results instead of making core search unavailable.

`/api/health` exposes the current vector runtime:

- `vectorMode: "embedded"` — local vector adapter is usable in this process.
- `vectorMode: "disabled"` — local vector is intentionally unavailable, for example CPU/AVX guard failure or a missing local vector index.
