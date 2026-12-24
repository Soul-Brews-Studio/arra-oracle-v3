import { LOCAL_STORE_PREFIX } from './cache/local-store';

/** This browser's storage, which may be blocked, full, or refuse a change. One door for Studio: nothing here throws. */
export const safeStorage = {
  getItem(key: string): string | null {
    try { return localStorage.getItem(key) ?? null; } catch { return null; }
  },
  setItem(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* full or blocked */ }
  },
  removeItem(key: string): void {
    try { localStorage.removeItem(key); } catch { /* blocked */ }
  },
};

/** A word one tab leaves for its own next load, which takes it away. No other tab sees it. */
export const nextLoad = {
  leave(key: string, value: string): void {
    try { sessionStorage.setItem(key, value); } catch { /* blocked: the next load begins without it */ }
  },
  take(key: string): string | null {
    try {
      const value = sessionStorage.getItem(key);
      sessionStorage.removeItem(key);
      return value;
    } catch { return null; }
  },
};

/** What is stored, null for nothing, and undefined when it cannot be told. Another tab may write meanwhile: two reads must agree. */
export function readSure(key: string): string | null | undefined {
  try {
    let last = localStorage.getItem(key) ?? null;
    for (let i = 0; i < 3; i += 1) {
      const next = localStorage.getItem(key) ?? null;
      if (next === last) return next;
      last = next;
    }
  } catch { /* blocked */ }
  return undefined;
}

/** Writes it, in the room of Studio's own cache when there is no other. True when the value is there afterwards. */
export function putRoom(key: string, value: string): boolean {
  safeStorage.setItem(key, value);
  if (readSure(key) === value) return true;
  dropCache();
  safeStorage.setItem(key, value);
  return readSure(key) === value;
}

/** Searches, lists and documents Studio can fetch again. */
function dropCache(): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
    for (const key of keys) if (key?.startsWith(LOCAL_STORE_PREFIX)) safeStorage.removeItem(key);
  } catch { /* blocked */ }
}

/** True when nothing is there afterwards. */
export function dropSure(key: string): boolean {
  safeStorage.removeItem(key);
  return readSure(key) === null;
}
