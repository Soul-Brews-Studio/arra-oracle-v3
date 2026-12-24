/**
 * A preload for the programs a test STARTS (tests/preload-this-machine-only.ts guards the test process itself, not its children): `arra` looks at
 * 127.0.0.1:47778 to see whether this machine has another arra, and on a developer's machine a real one answers there. A request to that port is refused as if
 * nobody listened, and its path is written into the file named in REFUSED_LOG.
 */
import { appendFileSync } from 'node:fs';

const real = globalThis.fetch;
const isLive = (address: string) => { try { return new URL(address).port === '47778'; } catch { return false; } };

globalThis.fetch = Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
  const address = input instanceof Request ? input.url : String(input);
  if (!isLive(address)) return real(input, init);
  if (process.env.REFUSED_LOG) appendFileSync(process.env.REFUSED_LOG, `${new URL(address).pathname}\n`);
  throw Object.assign(new Error('Unable to connect. Refused in a test: that is the live port'), { code: 'ConnectionRefused' });
}, real) as typeof fetch;
