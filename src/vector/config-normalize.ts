import type { VectorServerConfig, VectorStorageConfig } from './config.ts';

type RawVectorConfig = Partial<Omit<VectorServerConfig, 'version' | 'storage'>> & {
  version?: string;
  storage?: Partial<VectorStorageConfig>;
};

const VALID_VERSIONS = new Set(['1', '1.0', '2', '2.0', 'legacy']);

/** Settings of retired engines and the retired store registry (docs/RETIRED.md). An old file that still holds one loads; the key is dropped. */
const REMOVED_KEYS = ['qdrantUrl', 'qdrantApiKey', 'cfAccountId', 'cfApiToken', 'pythonVersion', 'service', 'endpoint'];
let warnedRemovedKeys = false;

function dropRemovedKeys(collections: VectorServerConfig['collections']): void {
  const found = new Set<string>();
  for (const collection of Object.values(record(collections))) {
    const entry = record(collection);
    for (const key of REMOVED_KEYS) if (key in entry) { delete entry[key]; found.add(key); }
  }
  warnRemovedKeys([...found]);
}

/** `storage.services` entries that pointed at a remote store (the retired registry) are dropped. */
function dropRemoteServices(storage: VectorStorageConfig): VectorStorageConfig {
  const services = Object.entries(storage.services);
  const local = services.filter(([, service]) => record(service).type !== 'proxy');
  if (local.length === services.length) return storage;
  warnRemovedKeys(['storage.services (proxy)']);
  return { ...storage, services: Object.fromEntries(local) };
}

function warnRemovedKeys(keys: string[]): void {
  if (!keys.length || warnedRemovedKeys) return;
  warnedRemovedKeys = true;
  console.warn(`[VectorConfig] vector-server.json: ignored removed key(s) ${keys.join(', ')}`);
}

let warnedRemote = false;

/** `proxy` was written into every generated file, so it goes quietly; a remote URL someone set gets one warning. */
function dropRemovedRemoteKeys(config: Record<string, unknown>): void {
  const found = ['vectorProxyUrl', 'vectorUrl'].filter((key) => config[key]);
  for (const key of ['vectorProxyUrl', 'vectorUrl', 'proxy']) delete config[key];
  if (!found.length || warnedRemote) return;
  warnedRemote = true;
  console.warn(`[VectorConfig] vector-server.json: ${found.join(', ')} is ignored, core no longer uses a remote vector service`);
}

export function normalizeVectorConfig(raw: unknown, defaults: VectorServerConfig): VectorServerConfig {
  const parsed = record(raw) as RawVectorConfig;
  const { storage: rawStorage, ...rest } = parsed;
  const version = normalizeVersion(parsed.version);
  const config: VectorServerConfig = {
    ...defaults,
    ...rest,
    version,
    host: parsed.host ?? defaults.host,
    port: parsed.port ?? defaults.port,
    collections: parsed.collections ?? (version.startsWith('2') ? {} : defaults.collections),
    dataPath: parsed.dataPath ?? defaults.dataPath,
    embeddingEndpoint: parsed.embeddingEndpoint ?? defaults.embeddingEndpoint,
  };
  dropRemovedKeys(config.collections);
  dropRemovedRemoteKeys(config as unknown as Record<string, unknown>);
  const storage = normalizeStorage(rawStorage, version.startsWith('2') ? defaults.storage : undefined);
  if (storage) config.storage = dropRemoteServices(storage);
  else delete config.storage;
  return config;
}

function normalizeVersion(version: string | undefined): VectorServerConfig['version'] {
  return VALID_VERSIONS.has(version ?? '') ? version as VectorServerConfig['version'] : 'legacy';
}

function normalizeStorage(
  storage: Partial<VectorStorageConfig> | undefined,
  fallback: VectorStorageConfig | undefined,
): VectorStorageConfig | undefined {
  if (!storage && !fallback) return undefined;
  const services = storage?.services ?? fallback?.services ?? {};
  const defaultService = storage?.default ?? fallback?.default ?? Object.keys(services)[0];
  if (!defaultService) return undefined;
  return { default: defaultService, services };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
