import { describe, expect, test } from 'bun:test';
import {
  databasePath, databaseStatus, formatSeconds, healthUptimeSeconds, pluginRows, pluginsStatus, statusTone,
  subsystemRows, vectorProxyRows, vectorStatus, type HealthView,
} from '../statusModel';

const health: HealthView = {
  status: 'degraded',
  healthStatus: 'degraded',
  server: 'oracle',
  uptimeSecondsBreakdown: { seconds: 90 },
  dbStatus: 'connected',
  dbCheck: { status: 'connected', path: '/tmp/oracle.db' },
  vectorStatus: 'down',
  pluginStatus: 'degraded',
  subsystems: {
    fts: { status: 'healthy', label: 'FTS healthy', critical: false },
    database: { status: 'healthy', label: 'database writable', detail: 'ok', critical: true, data: { path: '/tmp/sub.db' } },
  },
  plugins: { count: 2, status: 'degraded', items: [{ name: 'echo', status: 'ok' }, { name: 'broken', status: 'degraded', error: 'health check failed' }] },
};

describe('status model', () => {
  test('uptime comes from the breakdown when uptimeSeconds is absent', () => {
    expect(healthUptimeSeconds(health)).toBe(90);
    expect(formatSeconds(90)).toBe('1m 30s');
    expect(formatSeconds(12.4)).toBe('12s');
    expect(formatSeconds(undefined)).toBe('unknown');
  });

  test('subsystem status wins over the flat fields', () => {
    expect(databaseStatus(health)).toBe('healthy');
    expect(vectorStatus(health)).toBe('down');
    expect(pluginsStatus(health)).toBe('degraded');
    expect(databasePath(health)).toBe('/tmp/oracle.db');
    expect(databasePath({ subsystems: { database: { data: { path: '/tmp/sub.db' } } } })).toBe('/tmp/sub.db');
  });

  test('tones map status words', () => {
    expect(statusTone('connected')).toBe('ok');
    expect(statusTone('Healthy')).toBe('ok');
    expect(statusTone('degraded')).toBe('warn');
    expect(statusTone('down')).toBe('bad');
    expect(statusTone(undefined)).toBe('bad');
  });

  test('critical subsystems sort first; unhealthy plugins sort first', () => {
    expect(subsystemRows(health).map((r) => r.key)).toEqual(['database', 'fts']);
    expect(pluginRows(health).map((p) => p.name)).toEqual(['broken', 'echo']);
  });

  test('vector proxy rows from registered proxy services', () => {
    expect(vectorProxyRows({
      status: 'degraded',
      services: [
        { name: 'turbovec', type: 'proxy', endpoint: 'http://127.0.0.1:8787', health: { status: 'down', error: 'timeout' } },
        { name: 'local', type: 'engine' },
      ],
    })).toEqual([{ name: 'turbovec', status: 'down', endpoint: 'http://127.0.0.1:8787', detail: 'timeout' }]);
  });

  test('vector proxy falls back to VECTOR_URL, and is empty with neither', () => {
    expect(vectorProxyRows({ status: 'up', proxy: 'http://vec:1', engines: [{}, {}] })).toEqual([
      { name: 'VECTOR_URL', status: 'up', endpoint: 'http://vec:1', detail: '2 local engines bypassed by proxy health check' },
    ]);
    expect(vectorProxyRows({ status: 'down', engines: [] })).toEqual([]);
    expect(vectorProxyRows(null)).toEqual([]);
  });
});
