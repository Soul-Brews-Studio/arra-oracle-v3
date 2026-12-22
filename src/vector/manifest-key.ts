/**
 * Manifest key for a run scoped to a named space (#3383). Tenant ids match /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/, so they never
 * contain '#'. A model key is free text, so config writes and the indexer refuse keys that contain the separator: then
 * `<model>#space:<id>` cannot equal any model key, nor another (model, tenant) pair.
 */
export const TENANT_MANIFEST_SEP = '#space:';
/**
 * The separator #3383 shipped. Runs under it sent vectors to tenants/<id>/, so their rows say "embedded" for vectors the shared
 * store never got (#3388). The key moved to a new separator: a named space re-embeds once into the shared store, and the old
 * rows are the third kind `vectors manifest-orphans` moves aside. Still reserved, so no model key can equal one.
 */
export const LEGACY_TENANT_MANIFEST_SEP = '#tenant:';

export const modelKeyHasTenantSep = (key: string): boolean =>
  key.includes(TENANT_MANIFEST_SEP) || key.includes(LEGACY_TENANT_MANIFEST_SEP);

export const manifestKeyFor = (modelKey: string, tenant: string | undefined): string =>
  tenant ? `${modelKey}${TENANT_MANIFEST_SEP}${tenant}` : modelKey;
