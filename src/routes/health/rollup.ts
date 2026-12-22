type DbStatus = { status: 'connected' | 'error' };
type PluginStatus = 'ok' | 'degraded';
type VectorStatus = { status: 'ok' | 'degraded' | 'down' };
type VectorRuntimeStatus = { vectorMode: 'embedded' | 'disabled' };

export type HealthRollupStatus = 'ok' | 'degraded';

export function healthRollupStatus(
  db: DbStatus,
  pluginStatus: PluginStatus,
  vector: VectorStatus,
  runtime: VectorRuntimeStatus,
): HealthRollupStatus {
  if (db.status !== 'connected' || pluginStatus !== 'ok') return 'degraded';
  return vectorRollupOk(vector, runtime) ? 'ok' : 'degraded';
}

function vectorRollupOk(
  vector: VectorStatus,
  runtime: VectorRuntimeStatus,
): boolean {
  if (runtime.vectorMode === 'disabled') return true;
  return vector.status === 'ok';
}
