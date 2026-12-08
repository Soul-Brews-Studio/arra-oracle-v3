/**
 * What core says about a collection to a plugin engine on every `vector-proxy-v1` request (#3143). The protocol itself carries
 * no collection and no settings, so a plugin engine could serve only one collection with one config:
 *
 *   x-arra-collection: <collection name>            the collection this request is about (percent-encoded when not ASCII)
 *   x-arra-engine-config: {"model":"bge-m3",...}    that collection's settings, JSON, ASCII only
 *
 * The config holds what an engine needs to place and embed a collection: `model`, `dataPath`, `pythonVersion`, `qdrantUrl`
 * (without a user or password) and `cfAccountId`. NEVER a key or token (`qdrantApiKey`, `cfApiToken`): those stay in the
 * plugin's own env or `config`, so a request log, a proxy log or a trace of these headers cannot leak one.
 */
import type { VectorStoreConfig } from './factory.ts';

export const COLLECTION_HEADER = 'x-arra-collection';
export const ENGINE_CONFIG_HEADER = 'x-arra-engine-config';

function bareUrl(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  try {
    const url = new URL(value.trim());
    url.username = ''; url.password = ''; url.search = ''; url.hash = '';
    return url.toString().replace(/\/+$/, '');
  } catch { return undefined; }
}

/** The settings an engine may be told about a collection; keys with no value are left out. */
export function engineSettings(config: VectorStoreConfig): Record<string, string> {
  const settings: Record<string, string | undefined> = {
    model: config.embeddingModel?.trim() || undefined,
    dataPath: config.dataPath?.trim() || undefined,
    pythonVersion: config.pythonVersion?.trim() || undefined,
    qdrantUrl: bareUrl(config.qdrantUrl),
    cfAccountId: config.cfAccountId?.trim() || undefined,
  };
  return Object.fromEntries(Object.entries(settings).filter((entry): entry is [string, string] => !!entry[1]));
}

/** JSON with every non-ASCII character escaped: a header value must be latin1. */
const asciiJson = (value: unknown): string => JSON.stringify(value).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function engineRequestHeaders(collectionName: string, config: VectorStoreConfig): Record<string, string> {
  const headers: Record<string, string> = { [COLLECTION_HEADER]: /^[\x20-\x7e]*$/.test(collectionName) ? collectionName : encodeURIComponent(collectionName) };
  const settings = engineSettings(config);
  if (Object.keys(settings).length) headers[ENGINE_CONFIG_HEADER] = asciiJson(settings);
  return headers;
}
