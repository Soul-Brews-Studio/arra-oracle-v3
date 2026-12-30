// What GET /api/traces and GET /api/traces/:id answer, as far as the page reads them.
export interface TraceSummary {
  traceId: string;
  query: string;
  depth: number;
  fileCount: number;
  commitCount: number;
  issueCount: number;
  status: string;
  hasAwakening: boolean;
  createdAt: number;
  scope?: string;
  /** Only rows listed under Everything carry the space they live in. */
  tenant?: string;
  parentTraceId?: string | null;
  prevTraceId?: string | null;
  nextTraceId?: string | null;
}

export interface FoundFile { path: string; id?: string; type?: string; confidence?: string; matchReason?: string }
/** A learning, retro or resonance entry: a bare path/id, or an object that carries its document id. */
export type FoundRef = string | { id?: string; path?: string; title?: string };

export interface TraceDetail {
  traceId: string;
  query: string;
  queryType: string;
  project: string | null;
  tenant?: string;
  scope?: string;
  foundFiles: FoundFile[];
  foundCommits: Array<{ hash: string; shortHash?: string; message: string; date?: string }>;
  foundIssues: Array<{ number: number; title: string; state?: string; url?: string }>;
  foundRetrospectives: FoundRef[];
  foundLearnings: FoundRef[];
  foundResonance?: FoundRef[];
  fileCount: number;
  commitCount: number;
  issueCount: number;
  depth: number;
  parentTraceId: string | null;
  childTraceIds: string[];
  prevTraceId: string | null;
  nextTraceId: string | null;
  sessionId?: string | null;
  agentCount?: number;
  durationMs?: number | null;
  status: string;
  awakening: string | null;
  distilledToId?: string | null;
  distilledAt?: number | null;
  createdAt: number;
  updatedAt?: number;
}

/** A parent or child of a trace: its id, and its query when it could be read ('' when not). */
export interface TraceLink { traceId: string; query: string }
export interface TraceFamily { parent: TraceLink | null; children: TraceLink[] }

export type Loaded<T> = { ok: true; data: T } | { ok: false; status: number; message: string };
