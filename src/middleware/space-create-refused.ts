/**
 * A write the space-create gate refuses (src/middleware/space-create.ts, #3388) leaves one log line: method, path, the
 * space id, the status and the reason. Never the body, never a header. The gate answers in the fetch layer, before the
 * app's request logger, so without this a client that starts failing after a deploy would leave nothing in the log.
 * There is no cap here: limiting requests is the job of the gateway in front of arra (Kong, APISIX).
 */
import { startupRequestLogFormat } from './logger.ts';
import { pathForLog } from '../util/log-text.ts';

const MAX_TEXT = 200;

export type RefusedWrite = { event: 'space_create_refused'; method: string; path: string; space: string; status: 403; reason: string; timestamp: string };
export type RefusedWriteOptions = { now?: () => number; log?: (entry: RefusedWrite) => void };

/** Printable and short: the path and the space id come from the caller. */
const plain = (text: string): string => text.replace(/[^\x20-\x7e]/g, '?').slice(0, MAX_TEXT);
const pathOf = (request: Request): string => { try { return pathForLog(new URL(request.url).pathname); } catch { return ''; } };

function write(entry: RefusedWrite): void {
  if (startupRequestLogFormat() === 'json') return console.warn(JSON.stringify(entry));
  console.warn(`${entry.timestamp} ${entry.method} ${entry.path} ${entry.status} space-create refused [space ${entry.space}] ${entry.reason}`);
}

/** Returns `(request, space, reason, forbidden)`: logs the refusal and answers `forbidden()`, the gate's 403. */
export function createRefusedWrite(options: RefusedWriteOptions = {}) {
  const now = options.now ?? Date.now;
  const log = options.log ?? write;
  return function refusedWrite(request: Request, space: string, reason: string, forbidden: () => Response): Response {
    log({ event: 'space_create_refused', method: plain(request.method), path: plain(pathOf(request)), space: plain(space), status: 403, reason: plain(reason), timestamp: new Date(now()).toISOString() });
    return forbidden();
  };
}

/** The server's own. */
export const refusedWrite = createRefusedWrite();
