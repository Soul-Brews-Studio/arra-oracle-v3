// Test helper: the vector routes that used to share one factory (createVectorExportEndpoint(deps) and friends),
// rebuilt from their one-route files with the same options. Paths are full (/api/...), so no prefix wrapper.
// The server mounts src/routes/vector/routes.gen.ts; this file exists only so tests can hand stand-ins to a group.
import { Elysia } from 'elysia';
import type { RouteOptions } from '@/routes/route.ts';
import collectionCreate from '@/routes/vector/collection-create.ts';
import collectionDelete from '@/routes/vector/collection-delete.ts';
import collectionRename from '@/routes/vector/collection-rename.ts';
import configCollectionCreate from '@/routes/vector/config-collection-create.ts';
import configCollectionDelete from '@/routes/vector/config-collection-delete.ts';
import configCollectionPrimary from '@/routes/vector/config-collection-primary.ts';
import configCollectionTest from '@/routes/vector/config-collection-test.ts';
import configCollectionUpdate from '@/routes/vector/config-collection-update.ts';
import configGet from '@/routes/vector/config-get.ts';
import configReload from '@/routes/vector/config-reload.ts';
import configUpdate from '@/routes/vector/config-update.ts';
import costs from '@/routes/vector/costs.ts';
import costsUsage from '@/routes/vector/costs-usage.ts';
import exportFormats from '@/routes/vector/export-formats-list.ts';
import exportProgress from '@/routes/vector/export-progress.ts';
import exportRoute from '@/routes/vector/export.ts';
import fanout from '@/routes/vector/fanout.ts';
import fanoutCache from '@/routes/vector/fanout-cache.ts';
import fanoutCacheClear from '@/routes/vector/fanout-cache-clear.ts';
import health from '@/routes/vector/health.ts';
import indexModels from '@/routes/vector/index-models.ts';
import models from '@/routes/vector/models.ts';
import providers from '@/routes/vector/providers.ts';
import providersTest from '@/routes/vector/providers-test.ts';
import serviceRegister from '@/routes/vector/service-register.ts';
import serviceTest from '@/routes/vector/service-test.ts';
import serviceUnregister from '@/routes/vector/service-unregister.ts';
import services from '@/routes/vector/services.ts';
import status from '@/routes/vector/status.ts';

/** GET /api/vector/export/formats, /export/progress, /export (was createVectorExportEndpoint). */
export function vectorExportRoutes(deps: RouteOptions<typeof exportRoute> = {}) {
  return new Elysia().use(exportFormats).use(exportProgress.with(deps)).use(exportRoute.with(deps));
}

/** GET/DELETE /api/vector/fanout/cache, GET /api/vector/fanout (was createFanoutEndpoint). */
export function vectorFanoutRoutes(options: RouteOptions<typeof fanout> = {}) {
  return new Elysia().use(fanoutCache.with(options)).use(fanoutCacheClear.with(options)).use(fanout.with(options));
}

/** The /api/vector/services routes (was createVectorServicesApiEndpoint(registry, options)). */
export function vectorServicesRoutes(options: RouteOptions<typeof services> = {}) {
  return new Elysia().use(services.with(options)).use(serviceRegister.with(options))
    .use(serviceUnregister.with(options)).use(serviceTest.with(options));
}

/** GET /api/vector/providers, POST /api/vector/providers/test (was createVectorProvidersEndpoint). */
export function vectorProvidersRoutes(options: RouteOptions<typeof providers> = {}) {
  return new Elysia().use(providers.with(options)).use(providersTest.with(options));
}

/** GET /api/vector/costs, POST /api/vector/costs/usage (was createVectorCostsEndpoint). */
export function vectorCostsRoutes(options: RouteOptions<typeof costs> = {}) {
  return new Elysia().use(costs.with(options)).use(costsUsage.with(options));
}

/** GET /api/vector/health and /api/vector/status (was createVectorHealthEndpoint). */
export function vectorHealthRoutes(options: RouteOptions<typeof health> = {}) {
  return new Elysia().use(health.with(options)).use(status.with(options));
}

/** GET /api/vector/index/models and /api/vector/models (was createVectorModelEndpoints). */
export function vectorModelRoutes(options: RouteOptions<typeof models> = {}) {
  return new Elysia().use(indexModels.with(options)).use(models.with(options));
}

/** The eight /api/vector/config routes (was vectorConfigEndpoint / vectorConfigApiRoutes). */
export function vectorConfigRoutes() {
  return new Elysia().use(configGet).use(configReload).use(configUpdate).use(configCollectionTest)
    .use(configCollectionCreate).use(configCollectionPrimary).use(configCollectionDelete).use(configCollectionUpdate);
}

/** The three /api/vector/collections routes (was vectorCollectionsRoutes). */
export function vectorCollectionsRoutes() {
  return new Elysia().use(collectionCreate).use(collectionDelete).use(collectionRename);
}
