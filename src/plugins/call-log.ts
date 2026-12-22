/**
 * One line in the server's log for every call a plugin answers, so an open route's use can be seen afterwards. The request logger
 * (middleware/request-logger.ts) never sees them: the mount answers in an onRequest hook. Same form and same switch as its lines:
 *
 *   POST /api/zz/:id 200 12ms [1f0c22aa] [host] caller=nightly-check     over HTTP, also the plugin's own server and its proxy
 *   MCP zz:oracle_zz 200 8ms [1f0c22aa] [host]                          one of its tools (stderr: stdout is the stdio MCP channel)
 *   CALL aa>zz#handler 403 0ms [1f0c22aa] [host]                        another plugin through host.plugins.call
 *
 * The path is the declared one (`:id`, not the id). Never a query, a body, an argument or a header; `caller=` is a label (util/log-text.ts).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { requestIdFor, requestStartedAtFor } from '@/middleware/correlation.ts';
import { formatRequestLog, sandboxLabel, startupRequestLogFormat } from '@/middleware/logger.ts';
import { middlewareEnabled } from '@/middleware/switches.ts';
import { callerLabel, pathForLog } from '@/util/log-text.ts';
import { resultStatus } from './plugin-result.ts';

type Call = { requestId: string; caller?: string };
const calls = new AsyncLocalStorage<Call>();
const callOf = (request: Request): Call => ({ requestId: requestIdFor(request), caller: callerLabel(request.headers) });

/** What runs inside belongs to this request: the lines of tools and plugins it calls carry its id and label. */
export const inCallOf = <T>(request: Request, work: () => T): T => calls.run(callOf(request), work);

function line(method: string, path: string, status: number, startedAt: number, call: Call | undefined): void {
  if (!middlewareEnabled('request-logger')) return;
  const durationMs = Math.max(0, Math.round((performance.now() - startedAt) * 100) / 100);
  const text = formatRequestLog({ event: 'plugin_call', method, path, status, durationMs, correlationId: call?.requestId ?? '-', sandbox: sandboxLabel(), ...(call?.caller && { caller: call.caller }) }, startupRequestLogFormat());
  if (method === 'MCP' || method === 'CALL') console.error(text); else console.log(text);
}

/** Answers `request` for a plugin's route (`path` as declared) and writes its line, refusals included. */
export async function loggedRoute(request: Request, path: string | undefined, answer: () => Promise<Response>): Promise<Response> {
  const startedAt = requestStartedAtFor(request);
  let status = 500;
  try {
    const response = await inCallOf(request, answer);
    status = response.status;
    return response;
  } finally { line(request.method, path ?? pathForLog(new URL(request.url).pathname), status, startedAt, callOf(request)); }
}

const name = (text: string) => (/^[\w.:-]{1,80}$/.test(text) ? text : 'invalid');

/** Runs one tool (`MCP`, plugin and tool) or one call between plugins (`CALL`, from, to and handler) and writes its line. */
export async function loggedCall(what: ['MCP', plugin: string, tool: string] | ['CALL', from: string, to: string, handler: string], work: () => Promise<unknown>): Promise<unknown> {
  const startedAt = performance.now();
  const [method, first, second, handler] = what;
  const path = method === 'MCP' ? `${name(first)}:${name(second)}` : `${name(first)}>${name(second)}#${name(handler!)}`;
  let status = 500;
  try {
    const result = await work();
    status = resultStatus(result);
    return result;
  } finally { line(method, path, status, startedAt, calls.getStore()); }
}

/** A tool call the MCP server refused before the plugin was asked. */
export const logRefusedTool = (plugin: string, tool: string): void => { line('MCP', `${name(plugin)}:${name(tool)}`, 403, performance.now(), calls.getStore()); };
