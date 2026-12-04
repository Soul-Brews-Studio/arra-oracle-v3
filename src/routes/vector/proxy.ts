/**
 * Manifest-driven vector sidecar pass-through: one ALL route per active manifest entry, so the list is only known
 * at load and this is not a route file. It is mounted beside the folder's routes.gen.ts (src/extensions/vector/
 * routes.ts, src/vector-server.ts).
 */
import { Elysia } from 'elysia';
import { activeVectorProxyManifest, proxyVectorSidecarRequest } from '../../vector/proxy-manifest.ts';

function routePath(publicPath: string): string {
  const withoutApi = publicPath.startsWith('/api/') ? publicPath.slice('/api'.length) : publicPath;
  const rooted = withoutApi.startsWith('/') ? withoutApi : `/${withoutApi}`;
  return `/api${rooted.replace(/\/+$/, '')}*`;
}

export const vectorProxyEndpoint = new Elysia({ name: 'vector-proxy-manifest' });

for (const manifest of activeVectorProxyManifest()) {
  (vectorProxyEndpoint as any).route('ALL', routePath(manifest.path), ({ request }: any) =>
    proxyVectorSidecarRequest(request, [manifest]));
}
