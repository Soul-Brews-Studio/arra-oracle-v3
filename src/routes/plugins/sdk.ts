import { route } from '../route.ts';
import { sdkInfo } from '@/plugins/sdk/version.ts';

/** The server half of the plugin SDK (#3133): the version a plugin's `sdk` range is checked against, and what `host.sdk.has()` knows. */
export default route('GET /api/plugins/sdk', (app, path) => app.get(
  path,
  () => sdkInfo(),
  { detail: { tags: ['plugins'], summary: 'Plugin SDK version and features (ctx.host)' } },
));
