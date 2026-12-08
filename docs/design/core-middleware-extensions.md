# Design: a small core, a middleware chain, and extensions (backend and frontend)

Status: proposal, 2026-12-03. Phases 1-4 and the start of 6 built the same day; 5 (Studio) lives in ui-oracle and is not built yet.

The same three layers on both sides, with the same names, so a feature is one extension that brings its
server part and its UI part together, and can be switched off as one thing.

```
╔══════════════════════════════════════════════════════════════════════════════╗
║  ARRA: CORE + MIDDLEWARE + EXTENSIONS                         proposal 12-03 ║
║  core = cannot be switched off · middleware = ordered, named · ext = features║
╚══════════════════════════════════════════════════════════════════════════════╝

 1 ─ BACKEND (Elysia)                    FRONTEND (Studio, React)

   request                                  navigation
     │                                        │
   ┌─▼──────────────── CORE ──────────┐     ┌─▼──────────────── SHELL ─────────┐
   │ db · tenant · auth · body-limit  │     │ router · header · PageShell      │
   │ errors · telemetry · loader      │     │ auth/tenant context · loader     │
   └─┬────────────────────────────────┘     └─┬────────────────────────────────┘
     │ required, always on                    │ required, always on
   ┌─▼────────── MIDDLEWARE ──────────┐     ┌─▼────────── MIDDLEWARE ──────────┐
   │ cors · rate-limit · compress ·   │     │ error boundary · feature flags · │
   │ etag · metrics · request-logger  │     │ web-vitals · offline cache       │
   │ ORACLE_DISABLE_MIDDLEWARE=...    │     │ same switch, from /api/health    │
   └─┬────────────────────────────────┘     └─┬────────────────────────────────┘
     │ ordered by phase + before/after        │ ordered providers / guards
   ┌─▼────────── EXTENSIONS ──────────┐     ┌─▼────────── EXTENSIONS ──────────┐
   │ search · vector · forum · feed · │     │ the same names: their pages,     │
   │ thai-nlp · indexer · schedule …  │◄───►│ menu entries and slot widgets    │
   │ routes MCP CLI hooks jobs menu   │     │ routes · menu · slots · settings │
   └──────────────────────────────────┘     └──────────────────────────────────┘

 2 ─ ONE MANIFEST PER FEATURE           extension.ts, built in or installed

   name, version, depends              ── load order (dependency-resolver.ts, exists)
   routes / mcpTools / cliSubcommands  ── exist today in unified-manifest.ts
   menu                                ── exists (/api/menu)
   middleware  { name, phase, before?, after?, required? }        - - new
   hooks       { 'health.collect': fn, 'document.indexed': fn }   - - new
   jobs        { name, every, worker?: true }                     - - new
   settings    JSON schema → Settings page panel                  - - new
   frontend    { module: './ui/index.ts' } → pages, slots         - - new

 3 ─ LOAD SEQUENCE                      one order, printed at startup

   discover ─► resolve deps ─► validate config ─► middleware (sorted)
     ─► routes ─► hooks ─► jobs start ─► "Extensions: 14 on, 2 off (why)"
   a failing extension is contained and listed as failed; the core still starts.

 4 ─ HOOKS (Drupal-style)               core asks, extensions answer

   invoke('health.collect')         every extension adds its own health part
   invoke('document.indexed', doc)  NER, entity links, pointers react to new docs
   alter('search.candidates', c)    pointer index / Thai keys add candidates
   alter('search.results', r)       entity rerank, freshness, confidence
   each hook call is a span: hook.<name>/<extension>

 Today:  middleware list + switch + startup log + /api/health (switches.ts) ·
         unified plugin manifest (7 surfaces) · /api/menu · event-bus (3 events) ·
         dependency resolver · error containment · OpenTelemetry spans
 Missing: middleware / hooks / jobs / settings / frontend in the manifest ·
         the 40 built-in route clusters are not extensions yet · Studio apps
         are hard-coded imports in apps/all/src/App.tsx
```

## Why this shape

- **AI can't break the core** (design principle 1). The core is small and fixed: database, tenant
  isolation, auth, body limit, errors, telemetry and the loader. Everything else is an extension that can be
  switched off, reloaded or replaced without touching the core.
- **What is off is never a surprise.** The middleware switch already prints what is off at startup and in
  `GET /api/health -> middleware`. Extensions get the same: `ORACLE_DISABLE_EXTENSION=forum,canvas`, and
  `/api/health -> extensions` lists on / off / failed / why. The Studio reads the same list and hides the
  pages of anything that is off.
- **A feature is one folder.** Today the Thai NER feature is spread over `src/nlp`, `src/workers`,
  `src/search`, `src/routes/health` and `src/server.ts`. As an extension it is one folder with one manifest:
  a job, a `document.indexed` hook, an `alter('search.candidates')` hook and a `health.collect` part.
- **Measured, not guessed.** Each middleware, hook and job is a span (see docs/telemetry.md), so the cost
  of every extension shows up by name. Today's numbers: all middleware together 34 us/request; the slow
  things were synchronous scans in jobs and health, which per-extension spans and `eventLoop.blocked`
  now point at directly.

## Backend

### Middleware as data (phase 1, done 2026-12-03)

`MIDDLEWARE` in `src/middleware/switches.ts` is the one ordered list (25 entries: 5 fetch, 20 app), and its
order is the chain order. `src/middleware/chain.ts` holds how to make each one (`APP_MAKERS`, `FETCH_WRAPS`)
and builds both chains from the list: `useMiddlewareChain(app)` and `wrapFetchChain(app.fetch)`. `server.ts`
has no hand-written middleware `.use()` line left (293 -> 248 lines). The two hooks it used to write inline
are now named entries, both required: `api-token` and `cache-headers`.

- A name with no maker, or a maker with no name, throws at load (`chainGaps()`).
- `tests/server/middleware-chain.test.ts` pins the list order and the hook order createApp ends up with;
  swapping `compress` and `etag` turns it red.
- Same behaviour, checked: the hook order per lifecycle event and the status and headers of 11 requests
  (CORS preflight, 413, bad tenant, gzip, SPA shell...) are identical before and after, except the two
  inline hooks' new names.
- Not done: a `phase` field per entry. The hook order test shows the phases already; it earns its place when
  an extension adds middleware with `before`/`after` (phase 2).

### Extensions

```ts
// src/extensions/thai-nlp/extension.ts
export default defineExtension({
  name: 'thai-nlp', version: '1', depends: ['search'],
  enabled: (env) => env.ORACLE_THAI_NER === '1',
  jobs: [{ name: 'thai-ner', every: '10m', run: runThaiNerSweep }],
  hooks: {
    'document.indexed': (doc) => markThaiPending(doc),
    'search.candidates': (c, q) => c.concat(thaiPointerCandidates(q)),
    'health.collect': () => ({ thaiNer: thaiNerStatus(), thaiNlp: thaiNlpStatus() }),
  },
  frontend: { module: './ui/index.ts' },
});
```

- Built-in extensions live in `src/extensions/<name>/`; installed ones keep the existing plugin dirs and
  `plugin.json`. One loader reads both into the same registry.
- Hooks are plain functions in a typed map. `invoke` collects results, `alter` threads a value through
  each extension in dependency order. Each call is wrapped in `span()` and in error containment: a failing
  hook is logged and skipped, it does not fail the request.
- Jobs declare an interval and whether they run on a worker thread. The loader owns start, stop, the busy
  guard and the status shown in health. That removes the copy of the same timer code in every worker today.

### Extensions today (phase 2, done 2026-12-03)

- `src/extensions/define.ts`: `defineExtension({ name, what, depends?, off?, hooks?, jobs? })` and
  `HookMap`, the list of hooks the core asks. Hooks: `health.collect`, `document.entities`, `query.entityKeys`.
- `src/extensions/registry.ts`: on / off / failed and why; `invoke(hook)` runs every answer in dependency
  order inside a `hook.<name>/<extension>` span and contains a throw (the extension is marked failed, the
  request still answers); `startJobs` / `stopJobs`; `ORACLE_DISABLE_EXTENSION=<name>,...` (an extension
  whose dependency is off is off too, with that reason).
- Built-ins in `src/extensions/<name>/extension.ts`: `memory-consolidation`, `entity-backfill`,
  `thai-nlp` (jobs and hooks), and 21 route extensions at phase 6 (several have since moved out to plugins: docs/RETIRED.md lists each). Each brings its background job and its own part of `/api/health`. `server.ts` no longer
  imports any worker, and `health.ts` no longer imports their status functions.
- `GET /api/health -> extensions` lists them; startup prints `Extensions: 3 on (...)`.
- A part merges into the health answer one level deep and never overwrites a key the core wrote.
- Same answer, checked: the key paths of `/api/health` are identical before and after, plus `extensions`.

## Frontend

- The shell (`apps/all`) keeps the router, header, `PageShell`, auth and tenant context.
- Each app (studio, vector, canvas, feed, forum, schedule, indexer, pulse) exports one extension object:
  `{ name, routes, menu, slots, settingsPanel }`. `App.tsx` builds its routes from a registry, not from
  eight hand-written imports.
- **Slots** are named places other extensions can fill: `dashboard.cards`, `doc.sidebar`,
  `search.resultBadges`, `settings.panels`. Thai NER could add a "names in this note" box to
  `doc.sidebar` without the document page knowing about it.
- The menu stays one source: `/api/menu`, already built from the backend. An extension that is off on the
  server takes its pages and menu entries with it.
- Later, installed extensions ship their UI as an ES module served by the backend
  (`/api/extensions/<name>/ui.js`) and loaded lazily. Built-ins stay in the bundle.

## Phases (one hour each)

1. **Middleware as data** (done 2026-12-03): chain built from the list, same order, order pinned by a
   test. `server.ts` has no hand-written middleware `.use()` lines.
2. **Hooks + extension registry** (done 2026-12-03): `defineExtension`, `invoke` with spans,
   `/api/health -> extensions`, `ORACLE_DISABLE_EXTENSION`, first hook `health.collect`. `alter` waits for
   its first user (`search.candidates`, phase 3).
3. **Thai NLP as the first extension** (done 2026-12-03): `src/extensions/thai-nlp/extension.ts` owns its
   job, its health part and two hooks, `document.entities` and `query.entityKeys`. The search core and the
   backfill workers ask the hooks instead of importing Thai code (`extraDocumentEntities`,
   `extraQueryKeys` in `src/extensions/index.ts`). `ORACLE_DISABLE_EXTENSION=thai-nlp` takes all of it away
   (tests/search/thai-extension-switch.test.ts). The Thai modules themselves stay in `src/nlp` and
   `src/search`; moving the files is cosmetic and left out. `alter` is still not needed: both hooks add.
4. **Jobs owned by the loader** (done 2026-12-03): the registry starts and stops every job; the three
   workers share one loop, `intervalJob` in `src/extensions/job.ts` (config read at start, optional first
   run, never two runs at once, errors logged). 46 lines of copied timer code went. Sleep consolidation
   and entity backfill gained the busy guard Thai NER already had: a sweep slower than its interval no
   longer stacks. Worker threads: entity coverage and the document stats count on `src/db/count-worker.ts`
   since 91d6ccc7; a `worker: true` flag on a job waits for the next job that needs one.
5. **Frontend registry and slots**: apps/all from a registry, `doc.sidebar` and `dashboard.cards` slots.
6. **Route clusters as extensions** (started 2026-12-03): `forum`, `feed` and `schedule` are extensions with
   `routes`; the registry mounts them with the core routes, so the route set is identical with all on, and
   `ORACLE_DISABLE_EXTENSION=forum` unmounts `/api/threads` and `/api/thread/*` (404). Second batch the same
   day: canvas, traces, research, verify, supersede, export, watcher, fleet-log (11 route extensions; route
   set still identical; fleet-log left core for a plugin on 2026-12-08, #3147, so 10 of these remain; a test switches each off alone and checks it takes only its own routes). Left in
   `server.ts`: the core (auth, settings, health, search, tenants, metrics, plugins, MCP, menu, files) and the
   hub mount (arra, hub, instructions), which the hub door depends on. Batch 3: concepts, knowledge,
   sessions, dashboard, ask, old-studio-compat. Batch 4: vector, memory, vault, indexer (21 route
   extensions, 24 in all; 23 since the watcher left for a plugin, #3145). Route code is not in the definitions: each route extension has a `routes.ts`,
   collected in `src/extensions/routes.ts`, which only `server.ts` imports and hands to `registry.routes()`.
   Search and the CLI import the definitions for their hooks; route code there made an import cycle
   (the watcher route -> file-watcher service; the watcher is the `arra-watcher` plugin now, so the next example is the forum or the fleet-log route -> its store). A lazy `require()` hid it in `bun test` but broke the bundle:
   `bun build` refused it (top-level await below a required module), and with plain imports the bundled
   server died at start (tsyringe evaluated before reflect-metadata). Found by the Docker README test,
   which only runs when Docker is up (2026-12-04).

## Risks

- **Order bugs.** Middleware order is behaviour (tenant before auth, etag after compress). The sorted list
  must reproduce today's order exactly; a test pins it.
- **Hook overhead.** A hook call is a function call plus a span. On a hot path (search) the spans are the
  cost, and they are no-ops with tracing off.
- **Two plugin systems.** Built-in extensions and installed plugins must be one registry, or this adds a
  third kind of thing instead of removing two.
  Found 2026-12-03: there already is a third, `src/server/plugin/builtin.ts` (`ServerPlugin`, a list of
  built-in route clusters), which `server.ts` never mounts; only its own two tests import it. Retire it as
  the clusters move into `src/extensions/`, so the count goes down, not up.
  Done 2026-12-04: deleted. The one thing only it carried, the opt-in federation routes, is the `federation`
  extension (off unless `ORACLE_ENABLED_PLUGINS=federation`); the loader tests build their own plugin list.
  Moved 2026-12-08 to the plugin `arra-federation` (#3138, `docs/RETIRED.md`).
- **Tenant isolation stays core.** No extension can register a hook that runs before tenant resolution.

## Routes: one file, one route (2026-12-04)

Every route is its own file and says what it serves first:
`export default route('PATCH /api/thread/:id/status', (app, path) => app.patch(path, ...))` (`src/routes/route.ts`).
`scripts/gen-routes.ts` writes each folder's `routes.gen.ts` (route table, `default` app, `createRoutes(options)`);
`tests/build/routes-generated.test.ts` fails on a stale list, two routes in a file, or a route declared twice.
The 37 hand-written `index.ts` route lists are gone; 8 `index.ts` stay only for folder-wide hooks or a shared name
(arra, hub, settings, feed, vault: access checks; indexer-daemon: plugin dedupe; canvas: named instance;
knowledge: mounts learn + knowledge together). Mounted set unchanged: 240 METHOD+path pairs, diffed against
d4f273aa after every merge. Left: the vector proxy (`ALL /api/vector-db*`, built at load from the service
manifest), and `EXTENSION_ROUTES` still maps extension names to their folder's routes.
