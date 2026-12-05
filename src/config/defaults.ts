
/**
 * Can this runtime's SQLite load extensions at all? sqlite-vec is a loadable extension, and Bun's bundled
 * SQLite on macOS is built without SQLITE_ENABLE_LOAD_EXTENSION: loadExtension() throws "This build of
 * sqlite3 does not support dynamic extension loading" for any path (measured on Bun 1.4.5, 2026-11-30;
 * issue #3046 / PR #3056). A probe of a path that does not exist tells the two apart: a build that can
 * load says the file is missing, a build that cannot says so. Probed once; ORACLE_SQLITE_EXTENSIONS=1|0 overrides.
 */
type BunRequire = (id: string) => { Database?: new (path: string) => { loadExtension(p: string): void; close(): void } };

export function sqliteCanLoadExtensions(
  env: Record<string, string | undefined> = typeof process === 'undefined' ? {} : process.env,
): boolean {
  const forced = env.ORACLE_SQLITE_EXTENSIONS?.trim();
  if (forced === '1') return true;
  if (forced === '0') return false;
  // This module is also bundled into the Studio frontend (wizard defaults), where bun:sqlite does not
  // exist: load it at runtime under Bun only, so neither tsc nor Vite follows the import. In a browser
  // the probe answers true (the server decides the real engine; the wizard only shows a default).
  const req = (import.meta as unknown as { require?: BunRequire }).require;
  if (!req) return true;
  // Before the probe opens a Database (#3056). In a bundle (dist/server.js, the Docker image) the relative path
  // does not exist; there the bundle already ran sqlite-runtime through src/db/index.ts's first import.
  try { req('../db/sqlite-runtime.ts'); } catch { /* bundled: already loaded */ }
  const { Database } = req('bun:sqlite');
  if (!Database) return true;
  const db = new Database(':memory:');
  try {
    db.loadExtension('/nonexistent/arra-extension-probe');
    return true;
  } catch (error) {
    return !/does not support dynamic extension loading/i.test(String(error));
  } finally {
    db.close();
  }
}

/**
 * The vector engine a fresh install gets. sqlite-vec when this SQLite can load it, else LanceDB (a native
 * package, no extension loading). It was 'sqlite-vec' unconditionally, so on Bun every fresh install ran
 * with vector search silently off and reported "no embedder configured".
 */
export const DEFAULT_SAFE_VECTOR_ENGINE: 'sqlite-vec' | 'lancedb' = sqliteCanLoadExtensions() ? 'sqlite-vec' : 'lancedb';
export const DEFAULT_VECTOR_LOCAL_ENGINES = ['sqlite-vec', 'lancedb', 'qdrant'] as const;
export const DEFAULT_VECTOR_COLLECTION = {
  key: 'bge-m3',
  collection: 'oracle_knowledge_bge_m3',
  model: 'bge-m3',
  provider: 'ollama',
  adapter: DEFAULT_SAFE_VECTOR_ENGINE,
  primary: true,
  enabled: true,
} as const;

export type DefaultVectorConfigSource = 'file' | 'defaults';
export type DefaultVectorResolutionSource = 'config' | 'env' | 'detect' | 'first-run-default';
export type DefaultVectorBackendResolution = {
  engine: string;
  source: DefaultVectorResolutionSource;
  localDefault: boolean;
  returningUser: boolean;
  providerPrompt: false;
  wizard: 'optional';
  reason: string;
};

const SAFE_DEFAULT_ENGINES = new Set<string>(['sqlite-vec', 'lancedb']);
const LOCAL_ENGINE_SET = new Set<string>(DEFAULT_VECTOR_LOCAL_ENGINES);

export function detectDefaultVectorBackend(input: {
  envEngine?: string;
  configuredEngine?: string;
  configSource?: DefaultVectorConfigSource;
  hasExistingIndex?: boolean;
} = {}): DefaultVectorBackendResolution {
  const envEngine = normalizeLocalEngine(input.envEngine);
  if (envEngine) return resolution(envEngine, 'env', false, 'ORACLE_VECTOR_DB selects the local vector backend.');

  const configuredEngine = normalizeEngine(input.configuredEngine);
  if (input.configSource === 'file' && configuredEngine) {
    return resolution(configuredEngine, 'config', true, 'Existing vector-server.json selects the backend.');
  }
  if (input.hasExistingIndex && configuredEngine) {
    return resolution(configuredEngine, 'detect', true, 'Existing vector index was detected; keeping the current backend.');
  }
  return resolution(DEFAULT_SAFE_VECTOR_ENGINE, 'first-run-default', false, `Fresh installs use ${DEFAULT_SAFE_VECTOR_ENGINE} without a provider prompt.`);
}

function normalizeLocalEngine(value: string | undefined): string | null {
  const normalized = normalizeEngine(value);
  return normalized && LOCAL_ENGINE_SET.has(normalized) ? normalized : null;
}

function normalizeEngine(value: string | undefined): string | null {
  const normalized = value?.trim().toLowerCase();
  return normalized || null;
}

function resolution(engine: string, source: DefaultVectorResolutionSource, returningUser: boolean, reason: string): DefaultVectorBackendResolution {
  return {
    engine,
    source,
    returningUser,
    reason,
    localDefault: SAFE_DEFAULT_ENGINES.has(engine),
    providerPrompt: false,
    wizard: 'optional',
  };
}
