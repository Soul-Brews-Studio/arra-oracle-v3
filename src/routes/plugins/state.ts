import { codeStartedBy } from '@/catalog/turn-on.ts';
import { loginPluginRefusal } from '@/server/login-writes.ts';
import { t } from 'elysia';
import { route } from '../route.ts';
import { sanitizePluginName } from './model.ts';
import { forgetPluginChoice } from '@/catalog/state.ts';
import { forgetInstalledScan } from '@/catalog/installed.ts';
import { pluginNameOf, writePluginEnabled } from './manifest-state.ts';

export default route('PATCH /api/plugins/:name/state', (app, path) => app.patch(
  path,
  ({ params, body, request, set }) => {
    const refused = loginPluginRefusal(request, () => codeStartedBy([{ name: pluginNameOf(params.name), choice: { enabled: body.enabled } }]));
    if (refused) {
      set.status = 403;
      return { error: refused };
    }
    const result = writePluginEnabled(params.name, body.enabled);
    if (!result) {
      set.status = 404;
      return { error: 'plugin manifest not found', name: sanitizePluginName(params.name) };
    }
    if (!result.byChoice) forgetPluginChoice(result.name, 'enabled'); // plugin.json decides again (src/catalog/state.ts)
    forgetInstalledScan();
    return {
      ok: true,
      plugin: result.name,
      enabled: result.enabled,
      requiresRestart: true,
      message: 'Plugin manifest updated; restart/reload required for runtime surfaces to change.',
    };
  },
  {
    params: t.Object({ name: t.String({ minLength: 1 }) }),
    body: t.Object({ enabled: t.Boolean() }),
    detail: { tags: ['plugins'], summary: 'Enable or disable an installed plugin manifest' },
  },
));
