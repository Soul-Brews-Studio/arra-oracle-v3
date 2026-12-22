/** Vector sidecar passthrough backed by the unified proxy manifest shape. */
import { PrivateSpaceSharedVectorRefused, requestNamesPrivateSpace, SHARED_VECTOR_REFUSED } from './shared-vector-guard.ts';
import {
  defaultVectorProxyManifest,
  loadVectorConfig,
  type VectorProxyManifest,
} from './config.ts';
import { proxyRequestForManifest } from '../plugins/proxy-surface.ts';

export function activeVectorProxyManifest(config = loadVectorConfig()): VectorProxyManifest[] {
  return config?.proxy ?? defaultVectorProxyManifest();
}

export function proxyVectorSidecarRequest(
  request: Request,
  manifests: VectorProxyManifest[] = activeVectorProxyManifest(),
  env: NodeJS.ProcessEnv = process.env,
): Promise<Response | undefined> {
  // The sidecar is the shared store by another door: a private space is refused here too (#3436).
  if (requestNamesPrivateSpace(request)) return Promise.resolve(Response.json({ error: new PrivateSpaceSharedVectorRefused('vector sidecar').message, code: SHARED_VECTOR_REFUSED }, { status: 400 }));
  return proxyRequestForManifest(request, manifests, env);
}
