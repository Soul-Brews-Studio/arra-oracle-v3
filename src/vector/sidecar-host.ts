// Where the vector sidecar listens. It has no login of its own (it trusts whoever reaches it), so it binds loopback unless told otherwise (#3383).
export const DEFAULT_SIDECAR_HOST = '127.0.0.1';

export function sidecarHostname(env: Record<string, string | undefined> = process.env): string {
  return env.VECTOR_HOST?.trim() || DEFAULT_SIDECAR_HOST;
}
