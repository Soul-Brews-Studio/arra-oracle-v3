/// <reference path="./files.d.ts" />
/**
 * The page at /api/docs: Swagger UI from this server, at the version pinned in swagger-ui/SOURCE.json. Nothing on it comes
 * from another host, and no code stands in the page itself, so it carries the page policy of Studio with no exception.
 */
import { resolve } from 'node:path';
import { acceptedEncoding } from '../middleware/compress.ts';
import { pagePolicy } from '../middleware/page-policy.ts';
import script from './swagger-ui/swagger-ui-bundle.js.gz' with { type: 'file' };
import style from './swagger-ui/swagger-ui.css.gz' with { type: 'file' };

const FILES = '/api/v1/docs';
const JS = 'text/javascript; charset=utf-8';
const CSS = 'text/css; charset=utf-8';

const PAGE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Arra Oracle API</title>
  <link rel="icon" href="data:,">
  <link rel="stylesheet" href="${FILES}/swagger-ui.css">
  <link rel="stylesheet" href="${FILES}/page.css">
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="${FILES}/swagger-ui.js"></script>
  <script src="${FILES}/start.js"></script>
</body>
</html>
`;

/** One spec, this server's. The page's own address cannot name another one, and no validator is asked. */
const START = `window.ui = SwaggerUIBundle({
  url: '${FILES}/json',
  dom_id: '#swagger-ui',
  queryConfigEnabled: false,
  validatorUrl: null,
  persistAuthorization: true,
});
`;
const PAGE_STYLE = `body { margin: 0; }
@media (prefers-color-scheme: dark) {
  body { background-color: #222; color: #faf9fa; }
  .swagger-ui { filter: invert(92%) hue-rotate(180deg); }
  .swagger-ui .microlight { filter: invert(100%) hue-rotate(180deg); }
}
`;

/** Kept as gzip, served as it is; a client that takes no gzip gets the one unpacked copy, made when the first one asks. */
function packed(path: string, type: string): (request: Request) => Promise<Response> {
  const file = Bun.file(resolve(import.meta.dir, path)); // a full path from source, a name beside the file in a bundle
  let plain: Promise<Uint8Array<ArrayBuffer>> | undefined;
  return async (request) => {
    const headers = { 'content-type': type, vary: 'Accept-Encoding' };
    if (acceptedEncoding(request.headers.get('accept-encoding')) === 'gzip') return new Response(file, { headers: { ...headers, 'content-encoding': 'gzip' } });
    plain ??= file.bytes().then((bytes) => Bun.gunzipSync(bytes));
    return new Response(await plain, { headers });
  };
}
const text = (body: string, type: string) => async () => new Response(body, { headers: { 'content-type': type } });

const DOCS_FILES = new Map<string, (request: Request) => Promise<Response>>([
  ['swagger-ui.js', packed(script, JS)],
  ['swagger-ui.css', packed(style, CSS)],
  ['start.js', text(START, JS)],
  ['page.css', text(PAGE_STYLE, CSS)],
]);

export const docsFile = (name: string, request: Request): Promise<Response> | null => DOCS_FILES.get(name)?.(request) ?? null;

/** The policy of Studio's page, and its requests stay on this server too: the only data here is its own API. */
export const docsPage = (): Response => new Response(PAGE, {
  headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': `${pagePolicy(PAGE)}; connect-src 'self'` },
});
