// Passkey sign-in for arra (/api/auth/passkey/*): Touch ID, Face ID, Windows Hello, a phone or a key.
// WebAuthn runs only on https or localhost; the server says so with a hint when it is plain http.
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from '@simplewebauthn/browser';

export type Passkey = {
  id: string; label: string; rpId: string; deviceType: string; backedUp: boolean;
  createdAt: string; lastUsedAt: string | null;
};

async function call<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api/auth${path}`, {
    credentials: 'same-origin',
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers as Record<string, string>) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.success === false) throw new Error(body?.error ?? `${res.status} ${path}`);
  return (body?.data ?? body) as T;
}

/** Why passkeys cannot work on this page, or null when they can. */
export function passkeyBlocker(): string | null {
  if (!browserSupportsWebAuthn()) return 'This browser has no passkey support.';
  if (!window.isSecureContext) return `Passkeys need https (or localhost). Open this Studio through \`tailscale serve --https\`.`;
  return null;
}

export async function listPasskeys(): Promise<{ rpId: string | null; passkeys: Passkey[] }> {
  return call('/passkeys');
}

export async function addPasskey(label: string, setupCode?: string): Promise<Passkey> {
  const code = setupCode?.trim() || undefined;
  const { options } = await call('/passkey/register/options', { method: 'POST', body: JSON.stringify({ setupCode: code }) });
  const response = await startRegistration({ optionsJSON: options });
  const { passkey } = await call('/passkey/register/verify', { method: 'POST', body: JSON.stringify({ response, label, setupCode: code }) });
  return passkey;
}

export async function signInWithPasskey(): Promise<void> {
  const { options } = await call('/passkey/login/options', { method: 'POST', body: '{}' });
  const response = await startAuthentication({ optionsJSON: options });
  await call('/passkey/login/verify', { method: 'POST', body: JSON.stringify({ response }) });
}

export async function removePasskey(id: string): Promise<void> {
  await call(`/passkeys/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
