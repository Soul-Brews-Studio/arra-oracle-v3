# Hosted Studio local backend connection

Hosted Oracle Studio can talk directly to a user's local backend, matching the
Drizzle Studio pattern:

```text
https://studio.buildwithoracle.com/?host=localhost:47901
```

Studio asks before it uses another server: it shows the address and goes on
talking to the server it had until you click "Use this server". The default
server (`localhost:47778` on the hosted Studio) needs no question, and an
address you type under **Change host** is your answer already.

`BackendGate` hides the dashboard while `/api/health` is unreachable and shows a
"Connect to your Oracle" screen.

## What belongs to which server

- **The space token, the chosen space and tenant** are kept per server. They are
  never sent to another one; enter the token for that server under Settings.
  In the browser's storage each name ends with the server's address
  (`arra-tenant-token@http://localhost:47778`). When the browser refuses a change
  Studio needs there, it sends none of them and says so. Close other Studio tabs
  before you clear this site's storage.
- **A Tailscale login** counts only in the Studio the server itself serves. Open
  that one for its admin pages and its list of own spaces.
- **Plugin pages** are script, and run only from the server that serves Studio.
  The hosted Studio takes them from this computer (`localhost`, `127.0.0.1`, any
  port). A yes to another server is a yes to its data, not to its plugin pages.
- To run plugin pages of another server in a Studio you serve yourself, list its
  origin on the server that serves Studio:
  `ARRA_PLUGIN_SCRIPT_ORIGINS=https://oracle.example.com` (comma separated,
  default none; the other server must allow your Studio in `ARRA_CORS_ORIGINS`).
  Script from there can do everything you can do in Studio.
- The page is sent with a `Content-Security-Policy` that names the same places
  (`src/middleware/page-policy.ts`), so the browser refuses script from anywhere
  else. On Vercel plugin pages come only through its own `/api`. A plugin page that loads a library from a public CDN needs that origin
  in the list, or better its own copy of the library.

## User flow

1. Start the local backend:

   ```bash
   arra-oracle-v3 serve
   ```

2. Open hosted Studio (it talks to `localhost:47778` by itself):

   ```text
   https://studio.buildwithoracle.com
   ```

3. If the backend is not reachable, use Change host to enter a local host
   such as `localhost:47778` or `127.0.0.1:47778`.

## Backend CORS and PNA

The Bun backend default CORS policy allows:

- `http://localhost:3000`
- `http://127.0.0.1:3000`
- `http://localhost:4321`
- `http://127.0.0.1:4321`
- `https://studio.buildwithoracle.com`

Chrome Private Network Access preflights are handled by the existing
private-network middleware. For hosted Studio to local backend requests, the
preflight must include:

```http
Origin: https://studio.buildwithoracle.com
Access-Control-Request-Private-Network: true
```

The backend responds with:

```http
Access-Control-Allow-Origin: https://studio.buildwithoracle.com
Access-Control-Allow-Private-Network: true
```

The allowed origins are an exact list: the defaults in `src/middleware/cors.ts`
(the hosted Studio and the local dev ports), with no wildcard and no subdomain
rule. `ARRA_CORS_ORIGINS` (comma separated; legacy `ORACLE_CORS_ORIGIN`,
`CORS_ORIGIN`) REPLACES that list, it does not add to it: name the hosted Studio
and the dev ports in it too when you use them. An allowed origin may send
credentials and read answers, so name only origins you run.

The hosted Studio is the only public page on the default list. Whoever opens
another page against this server names it, for example:

```bash
ARRA_CORS_ORIGINS=https://studio.buildwithoracle.com,https://studio.example.com
```
