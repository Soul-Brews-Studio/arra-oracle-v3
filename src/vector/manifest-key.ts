/**
 * Manifest key for a run scoped to a named space (#3383). Tenant ids match /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/, so they never
 * contain '#'. A model key is free text, so config writes and the indexer refuse keys that contain the separator: then
 * `<model>#tenant:<id>` cannot equal any model key, nor another (model, tenant) pair.
 */
export const TENANT_MANIFEST_SEP = '#tenant:';

export const modelKeyHasTenantSep = (key: string): boolean => key.includes(TENANT_MANIFEST_SEP);

export const manifestKeyFor = (modelKey: string, tenant: string | undefined): string =>
  tenant ? `${modelKey}${TENANT_MANIFEST_SEP}${tenant}` : modelKey;
