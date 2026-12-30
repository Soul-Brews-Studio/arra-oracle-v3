import { tokenFetch } from '../../../src/arra/loopback-base.ts';
import { apiFetch, sayNoTokenSent, withMasterBearer } from "../lib/api.ts";
import { ownArra } from "../lib/own-arra.ts";

/** Who answers: the address of a server, or the folder of your own arra. */
export function sessionApiBase(): string {
  const own = ownArra();
  if (own) return own.root;
  const raw = process.env.ORACLE_API ?? "http://localhost:47778";
  return raw.replace(/\/$/, "");
}

export async function sessionFetch(path: string, opts?: RequestInit): Promise<Response> {
  if (ownArra()) return apiFetch(path, opts);
  const url = `${sessionApiBase()}${path}`;
  try {
    return sayNoTokenSent(sessionApiBase(), await tokenFetch(url, withMasterBearer(sessionApiBase(), path, opts)), opts);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Cannot reach ARRA Oracle at ${sessionApiBase()}\n` +
      `  → Is the server running? Try: bun run server  (in arra-oracle-v3 repo)\n` +
      `  → Override with ORACLE_API=http://localhost:<port>\n` +
      `  Original: ${msg}`,
    );
  }
}
