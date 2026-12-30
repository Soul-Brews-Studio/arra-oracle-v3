/**
 * Validation for `host.traces` (#3374, SDK 0.3.0). Every failure throws `host.traces.<call>: trace <i>: <why>` BEFORE any
 * write, so a bad entry never leaves half a call behind. Unknown keys are refused by name: `createdBy`, `tenantId`,
 * `queryType`, `status` and `traceId` can never come from a plugin (the owner is `plugin:<name>`, the tenant is the active space).
 */
export const MAX_SESSION_TRACES = 500;
export const SESSION_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_QUERY = 500;
const CONTROL = /[\u0000-\u001f\u007f]/;
const SCOPES = ['project', 'cross-project', 'human'];
const FILE_TYPES = ['learning', 'retro', 'resonance', 'other'];
const CONFIDENCE = ['high', 'medium', 'low'];
const PUT_KEYS = new Set(['sessionId', 'query', 'createdAt', 'project', 'scope', 'durationMs', 'agentCount', 'foundFiles']);
const ADOPT_KEYS = new Set(['sessionId', 'query']);

type Obj = Record<string, unknown>;
const fail = (call: string, i: number, why: string): never => { throw new Error(`host.traces.${call}: trace ${i}: ${why}`); };

function shape(items: unknown, call: string): Obj[] {
  if (!Array.isArray(items)) throw new Error(`host.traces.${call} needs an array of traces`);
  if (items.length === 0) throw new Error(`host.traces.${call} needs a non-empty array of traces`);
  if (items.length > MAX_SESSION_TRACES) throw new Error(`host.traces.${call} takes up to ${MAX_SESSION_TRACES} traces a call, got ${items.length}`);
  return items as Obj[];
}

function entry(item: unknown, i: number, call: string, keys: Set<string>, seen: Set<string>): Obj {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return fail(call, i, 'is not an object');
  const o = item as Obj;
  for (const key of Object.keys(o)) if (!keys.has(key)) fail(call, i, `unknown field ${JSON.stringify(key)}`);
  if (typeof o.sessionId !== 'string' || !SESSION_ID_RE.test(o.sessionId)) fail(call, i, `sessionId must match ${SESSION_ID_RE}`);
  if (seen.has(o.sessionId as string)) fail(call, i, `sessionId ${o.sessionId} is twice in this call`);
  seen.add(o.sessionId as string);
  if (typeof o.query !== 'string') return fail(call, i, 'query must be text');
  if (!o.query.trim()) fail(call, i, 'query is empty');
  if (o.query.length > MAX_QUERY) fail(call, i, `query is over ${MAX_QUERY} characters`);
  if (CONTROL.test(o.query)) fail(call, i, 'query must be one line without control characters');
  return o;
}

const isInt = (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER) => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

function checkFile(f: unknown, i: number, j: number): void {
  const at = `foundFiles[${j}]`;
  if (typeof f !== 'object' || f === null || Array.isArray(f)) return fail('put', i, `${at} is not an object`);
  const o = f as Obj;
  for (const key of Object.keys(o)) if (!['path', 'type', 'matchReason', 'confidence'].includes(key)) fail('put', i, `${at}: unknown field ${JSON.stringify(key)}`);
  if (typeof o.path !== 'string' || !o.path || o.path.length > 1000) fail('put', i, `${at}: path must be text of 1..1000 characters`);
  if (typeof o.type !== 'string' || !FILE_TYPES.includes(o.type)) fail('put', i, `${at}: type must be one of ${FILE_TYPES.join(', ')}`);
  if (o.matchReason !== undefined && (typeof o.matchReason !== 'string' || o.matchReason.length > 200)) fail('put', i, `${at}: matchReason must be text of up to 200 characters`);
  if (o.confidence !== undefined && (typeof o.confidence !== 'string' || !CONFIDENCE.includes(o.confidence))) fail('put', i, `${at}: confidence must be one of ${CONFIDENCE.join(', ')}`);
}

export function checkSessionTraces(items: unknown, call = 'put'): void {
  const seen = new Set<string>();
  shape(items, call).forEach((item, i) => {
    const o = entry(item, i, call, PUT_KEYS, seen);
    if (o.createdAt !== undefined && !isInt(o.createdAt, 1)) fail(call, i, 'createdAt must be a positive integer (ms)');
    if (o.project != null && (typeof o.project !== 'string' || o.project.length > 200)) fail(call, i, 'project must be text of up to 200 characters, or null');
    if (o.scope !== undefined && (typeof o.scope !== 'string' || !SCOPES.includes(o.scope))) fail(call, i, `scope must be one of ${SCOPES.join(', ')}`);
    if (o.durationMs != null && !isInt(o.durationMs, 0)) fail(call, i, 'durationMs must be an integer >= 0, or null');
    if (o.agentCount !== undefined && !isInt(o.agentCount, 1, 10000)) fail(call, i, 'agentCount must be an integer from 1 to 10000');
    if (o.foundFiles !== undefined) {
      if (!Array.isArray(o.foundFiles) || o.foundFiles.length > 500) fail(call, i, 'foundFiles must be an array of up to 500 entries');
      (o.foundFiles as unknown[]).forEach((f, j) => checkFile(f, i, j));
    }
  });
}

export function checkAdoptItems(items: unknown, opts: unknown): void {
  const o = (typeof opts === 'object' && opts !== null ? opts : {}) as Obj;
  if (!isInt(o.writtenBefore, 1) || (o.writtenBefore as number) > Date.now()) throw new Error('host.traces.adopt needs opts.writtenBefore: a positive integer (ms) not in the future');
  if (o.project !== undefined && (typeof o.project !== 'string' || o.project.length > 200)) throw new Error('host.traces.adopt: opts.project must be text of up to 200 characters');
  const seen = new Set<string>();
  shape(items, 'adopt').forEach((item, i) => entry(item, i, 'adopt', ADOPT_KEYS, seen));
}
