// Normalizers for the Vector documents browser (/api/v1/vector/documents).

export type VectorDocCollection = { key: string; collection: string; model?: string; adapter?: string; count?: number };
export type VectorDocument = {
  id: string;
  content: string;
  type?: string;
  source_file?: string;
  metadata?: Record<string, unknown>;
};
export type VectorDocumentsPage = {
  documents: VectorDocument[];
  total: number;
  page: number;
  limit: number;
  hasNext: boolean;
};

export const DOCUMENTS_PAGE_LIMIT = 50;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
function str(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}
function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
function optionalNum(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function docPreview(content: string): string {
  const compact = content.replace(/\s+/g, ' ').trim();
  return compact.length > 100 ? `${compact.slice(0, 100)}…` : compact;
}

/** Accepts `{models: {...}}`, `{models: [...]}` or a bare array/record. */
export function normalizeVectorCollections(payload: unknown): VectorDocCollection[] {
  const raw = isRecord(payload) && !Array.isArray(payload) ? payload.models : payload;
  if (Array.isArray(raw)) {
    return raw.map((item, index) => {
      const row = isRecord(item) ? item : {};
      const collection = str(row.collection, str(row.name, str(row.key, `collection-${index + 1}`)));
      return { key: str(row.key, collection), collection, model: str(row.model), adapter: str(row.adapter), count: optionalNum(row.count) };
    });
  }
  if (!isRecord(raw)) return [];
  return Object.entries(raw).map(([key, value]) => {
    const row = isRecord(value) ? value : {};
    return { key, collection: str(row.collection, key), model: str(row.model), adapter: str(row.adapter), count: optionalNum(row.count) };
  });
}

export function normalizeVectorDocuments(payload: unknown, fallbackPage: number, fallbackLimit: number): VectorDocumentsPage {
  const row = isRecord(payload) ? payload : {};
  const rawDocs = Array.isArray(row.documents) ? row.documents : Array.isArray(row.items) ? row.items : [];
  const documents = rawDocs.map((item, index): VectorDocument => {
    const doc = isRecord(item) ? item : {};
    const metadata = isRecord(doc.metadata) ? doc.metadata : undefined;
    return {
      id: str(doc.id, `document-${index + 1}`),
      content: str(doc.content, str(doc.document)),
      type: str(doc.type, str(metadata?.type, '—')),
      source_file: str(doc.source_file, str(doc.sourceFile, str(metadata?.source_file, '—'))),
      metadata,
    };
  });
  const total = num(row.total, documents.length);
  const page = num(row.page, fallbackPage);
  const limit = num(row.limit, fallbackLimit);
  const hasNext = typeof row.hasNext === 'boolean' ? row.hasNext : page * limit < total;
  return { documents, total, page, limit, hasNext };
}

export function documentsStatus(collection: string, state: string, page: number, shown: number, total: number): string {
  if (!collection) return 'Select a vector collection to browse documents.';
  if (state === 'loading') return `Loading page ${page} from ${collection}…`;
  if (state === 'error') return 'Could not load vector documents.';
  if (!shown) return `No documents found in ${collection}.`;
  return `Showing ${shown} of ${total} documents from ${collection}.`;
}

export function rowsLabel(page: number, limit: number, total: number): string {
  if (!total) return 'No rows';
  return `Rows ${(page - 1) * limit + 1}-${Math.min(page * limit, total)} of ${total}`;
}
