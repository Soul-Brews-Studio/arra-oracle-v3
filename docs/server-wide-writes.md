# Writes that every space sees, and writes from a page of another site

## For the owner of the server

The menu, the memory tiers and the content types are one for the whole server: every space reads the same list. Changing them asks for a
store admin ([admin-trust.md](./admin-trust.md), "Who is an admin"): the master token, a login of `ARRA_ADMIN_LOGINS` from this server's own
Studio, or, on a server without any credential, the person at the machine.

| Area | Routes |
|---|---|
| menu (`src/routes/menu/index.ts`) | every `POST`, `PUT`, `PATCH`, `DELETE` under `/api/menu` |
| tiers (`src/routes/tiers/index.ts`) | `PUT /api/tiers`, `PATCH /api/tiers/:key`, `POST /api/tiers/resolve` with `dry_run: false` |
| content types (`src/routes/content-types/index.ts`) | `PUT /api/content-types/:key` |

Reads are open as before, and so is the dry run of `POST /api/tiers/resolve`. `POST /api/tiers/move` and `POST /api/tiers/tool/:verb` work
on one note and are not in this list.

### What each client sends

| Client | Credential | Result on a server with credentials |
|---|---|---|
| Studio from the server itself, through `tailscale serve` | the login | an admin's login saves; any other sees the reason on the page |
| Studio on `http://localhost` | none | 401; use the admin login, the command line or MCP |
| Studio from another origin | none that counts | 401 |
| `arra-cli menu ...` | `ARRA_API_TOKEN`, `ARRA_API_KEY` or `ORACLE_MCP_HTTP_TOKEN` of its environment, to a server on this machine | saves with the master token |
| stdio MCP in front of a server (`ORACLE_HTTP_URL`) | the same three; `ORACLE_MCP_HTTP_TOKEN` to this machine only | saves with the master token; without one the answer says which variable to set |
| stdio MCP with its own database | none needed: it is the operator's process | saves |
| `/mcp` | the Bearer | the master token saves; a member token and a paired oracle are refused (`src/mcp/member-policy.ts`, `src/mcp/peer-policy.ts`) |

The tools are `oracle_menu_set`, `oracle_tier_set`, `oracle_type_set` and `oracle_tier_resolve` with `dry_run: false`. `oracle_vector_set` and
`oracle_vector_test` follow the same line: the operator's stdio process and the master token.

### The option `listedOrigins`

In open local mode (no credential of any kind on the server) a Studio served from another origin may save the menu, the tiers and the types
when its exact origin is on the CORS list (`ARRA_CORS_ORIGINS`, by default the hosted Studio and the local ports 3000 and 4321). It holds only for a request from the
machine itself: a loopback peer, a loopback `Host`, and none of the headers a relay adds (`tailscale-*`, `x-forwarded-for`, `x-forwarded-host`,
`forwarded`, `cf-*`). An `Origin` alone opens nothing. Once a credential is configured the option has no effect.

It is one constant, `WITH_LISTED_ORIGINS` in `src/server/store-admin.ts`; `{}` there closes it. The other admin routes (settings, plugins,
vector, index) do not use it.

## A write from a page of another site

`src/middleware/cross-site-writes.ts` answers 403 to every `POST`, `PUT`, `PATCH` and `DELETE` that a browser marks as sent by another site
(`Sec-Fetch-Site`, or without it an `Origin` that is not this `Host`), on core's routes and on every plugin's. Let on are:

- a request with neither header: the command line, curl, MCP clients, paired oracles and the hub's nodes;
- an origin on the CORS list, so a hosted Studio saves notes, traces and threads where the server's owner allows that origin. This gives the
  page no right of its own: the route still asks for whatever it asks of everybody, and a login does not count there;
- the server's own token as Bearer;
- `/mcp`: it takes a Bearer for every call, and desktop MCP clients send an `Origin` of their own. The list is `OPEN_TO_OTHER_SITES`, each entry with its reason.
