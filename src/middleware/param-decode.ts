import { Elysia } from 'elysia';

// Elysia decodes route params like decodeURI: it leaves the escapes of reserved characters encoded
// (`x%2Fy` stays `x%2Fy`), while every client encodes ids with encodeURIComponent. An id with a `/`
// (every indexed note on m6) therefore never matched its row. This finishes the decoding, for
// exactly the escapes decodeURI keeps. A full decodeURIComponent would decode `%25` a second time.
const RESERVED_ESCAPE = /%(2F|3F|23|3A|40|26|3D|2B|24|2C|3B)/gi;

export function decodeReservedEscapes(value: string): string {
  return value.replace(RESERVED_ESCAPE, (m) => decodeURIComponent(m));
}

export function createParamDecodeMiddleware() {
  return new Elysia({ name: 'param-decode' })
    .onTransform({ as: 'global' }, function paramDecodeOnTransform(ctx) {
      const params = (ctx as { params?: Record<string, unknown> }).params;
      if (!params) return;
      for (const key of Object.keys(params)) {
        const v = params[key];
        if (typeof v === 'string' && v.includes('%')) params[key] = decodeReservedEscapes(v);
      }
    });
}
