// Federation mesh capability provider (/api/federation). Opt-in: off unless ORACLE_ENABLED_PLUGINS (or the legacy
// ARRA_ENABLED_PLUGINS) names `federation` or `*`. It used to be listed only in src/server/plugin/builtin.ts, which
// no server mounted, so that switch did nothing until this extension (2026-12-04).
import { defineExtension } from '../define.ts';

function optedIn(env: Record<string, string | undefined>): boolean {
  const list = (env.ORACLE_ENABLED_PLUGINS ?? env.ARRA_ENABLED_PLUGINS ?? '').split(',').map((s) => s.trim());
  return list.includes('federation') || list.includes('*');
}

export default defineExtension({
  name: 'federation',
  what: 'federation mesh capability provider (/api/federation)',
  off: (env) => (optedIn(env) ? undefined : 'opt-in: set ORACLE_ENABLED_PLUGINS=federation'),
});
