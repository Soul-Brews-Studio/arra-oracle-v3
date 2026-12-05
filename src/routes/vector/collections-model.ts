/** What the /api/vector/collections routes share: schemas and config persistence. */
import { t } from 'elysia';
import { reloadCachedVectorStores } from '../../vector/factory.ts';
import { configToModels, type VectorServerConfig } from '../../vector/config.ts';
import {
  atomicWriteVectorConfig,
  resolveCollection,
} from './config-api-utils.ts';

const adapterSchema = t.Union([
  t.Literal('chroma'),
  t.Literal('sqlite-vec'),
  t.Literal('lancedb'),
  t.Literal('qdrant'),
  t.Literal('cloudflare-vectorize'),
  t.Literal('proxy'),
]);

export const collectionCreateSchema = t.Object({
  name: t.String({ minLength: 1 }),
  collection: t.Optional(t.String()),
  adapter: t.Optional(adapterSchema),
  model: t.String({ minLength: 1 }),
  provider: t.Optional(t.String()),
  service: t.Optional(t.String()),
  endpoint: t.Optional(t.String()),
  enabled: t.Optional(t.Boolean()),
  primary: t.Optional(t.Boolean()),
  embedder: t.Optional(t.Any()),
});

export const collectionRenameSchema = t.Object({
  name: t.Optional(t.String({ minLength: 1 })),
  newName: t.Optional(t.String({ minLength: 1 })),
});

export type RenameBody = { name?: string; newName?: string };

export function cleanName(value: string | undefined): string | { error: string } {
  const name = value?.trim();
  if (!name) return { error: 'name must be a non-empty string' };
  return name;
}

export async function persistConfig(config: VectorServerConfig) {
  const path = atomicWriteVectorConfig(config);
  await reloadCachedVectorStores(configToModels(config));
  return path;
}

export function collectionConflict(config: VectorServerConfig, name: string, except?: string): boolean {
  const match = resolveCollection(config, name);
  return Boolean(match && match[0] !== except);
}

export function renamedConfig(config: VectorServerConfig, from: string, to: string): VectorServerConfig {
  return {
    ...config,
    collections: Object.fromEntries(Object.entries(config.collections).map(([key, value]) => (
      key === from ? [to, value] : [key, value]
    ))),
  };
}

export const collectionNameParams = () => t.Object({ name: t.String({ minLength: 1 }) });
