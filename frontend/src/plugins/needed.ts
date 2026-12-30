/**
 * Switching off a plugin that others need (#3164). The server refuses with 409 and `dependents`, the plugins that are on
 * and list it in `depends`, unless the request carries `force: true` (src/catalog/dependents.ts). The Studio asks first:
 * the kit's confirm dialog names those plugins, its danger button sends the same change again with `force`, and Cancel
 * sends nothing more. Both switches go through here: the row on the Plugins page and the button on a plugin's own page.
 */
import { askConfirm, type TFunction } from '@ui-oracle/shared-ui';
import { changePlugin, NeededError, type PluginChange, type PluginChanged } from './catalog';

/** The kit's askConfirm; a test passes a stand-in with the same call. */
export type Ask = typeof askConfirm;

/** changePlugin; when other plugins need this one, ask, then force it or leave it. `null`: cancelled, nothing changed. */
export async function changeOrForce(name: string, change: PluginChange, t: TFunction, ask: Ask = askConfirm): Promise<PluginChanged | null> {
  try {
    return await changePlugin(name, change);
  } catch (error) {
    if (!(error instanceof NeededError)) throw error;
    const forced = await ask({
      title: t('plugins.needed.title', { name }),
      body: t('plugins.needed.body', { name, names: error.dependents.join(', '), count: error.dependents.length }),
      confirm: t('plugins.needed.force'),
      danger: true,
    });
    return forced ? changePlugin(name, { ...change, force: true }) : null;
  }
}
