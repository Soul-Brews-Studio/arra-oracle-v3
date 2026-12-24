type FetchHandler = (request: Request) => Response | Promise<Response>;
type DedupKey = string | null;
type DedupKeyFn = (request: Request) => DedupKey;

type ResponseSnapshot = {
  body: ArrayBuffer | null;
  headers: [string, string][];
  status: number;
  statusText: string;
};

export type RequestDedupOptions = {
  key?: DedupKeyFn;
  store?: Map<string, Promise<ResponseSnapshot | null>>;
};

const COALESCED_METHODS = new Set(['GET', 'HEAD']);
const defaultStore = new Map<string, Promise<ResponseSnapshot | null>>();

/**
 * Every header of the request, sorted. Two requests share an answer only when nothing in them differs: the gates decide by
 * header (Bearer, tenant, the relayed login, Host, Origin, the peer address the server stamps), so a key that left one out
 * would hand one caller's answer to another. A list of names goes stale when a gate reads a new header; all of them cannot.
 */
function variantScope(request: Request): string {
  return [...request.headers.entries()]
    .map(([name, value]) => `${name.toLowerCase()}:${value}`)
    .sort()
    .join('\n');
}

export function requestDedupKey(request: Request): DedupKey {
  const method = request.method.toUpperCase();
  return COALESCED_METHODS.has(method) ? `${method} ${request.url}\n${variantScope(request)}` : null;
}

async function responseSnapshot(response: Response): Promise<ResponseSnapshot> {
  return {
    body: response.body === null ? null : await response.arrayBuffer(),
    headers: [...response.headers.entries()],
    status: response.status,
    statusText: response.statusText,
  };
}

function snapshotResponse(snapshot: ResponseSnapshot): Response {
  const body = snapshot.body === null ? null : snapshot.body.slice(0);
  return new Response(body, {
    headers: snapshot.headers,
    status: snapshot.status,
    statusText: snapshot.statusText,
  });
}

const isEventStream = (response: Response) => (response.headers.get('content-type') ?? '').toLowerCase().startsWith('text/event-stream');

/**
 * Concurrent identical GETs share one handler run, by buffering its body. A `text/event-stream` answer has no end to wait for
 * (buffering it holds the headers back until the stream closes: the client sees a 408 after the request timeout), so the first
 * caller gets the live stream and anyone who waited on it runs the request again for a stream of their own.
 */
export async function handleRequestDedup(
  request: Request,
  next: FetchHandler,
  options: RequestDedupOptions = {},
): Promise<Response> {
  const key = (options.key ?? requestDedupKey)(request);
  if (!key) return next(request);

  const store = options.store ?? defaultStore;
  const existing = store.get(key);
  if (existing) {
    const shared = await existing;
    return shared ? snapshotResponse(shared) : next(request);
  }

  let stream: Response | undefined;
  const pending = Promise.resolve().then(() => next(request)).then((response) => {
    if (!isEventStream(response)) return responseSnapshot(response);
    stream = response;
    return null;
  });
  store.set(key, pending);

  try {
    const shared = await pending;
    return shared ? snapshotResponse(shared) : stream!;
  } finally {
    if (store.get(key) === pending) store.delete(key);
  }
}

export function createRequestDedupFetch(next: FetchHandler, options: RequestDedupOptions = {}): FetchHandler {
  const store = options.store ?? new Map<string, Promise<ResponseSnapshot | null>>();
  return (request) => handleRequestDedup(request, next, { ...options, store });
}
