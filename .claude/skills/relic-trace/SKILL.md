---
name: relic-trace
description: Bring relic5 sessions in as traces and relic5 memory notes in as documents, into the plugin's private space, with the arra relic plugin. Use when asked to sync relic sessions or memory into arra, adopt the older tool's traces, or check relic status. Dry run first; apply only on the user's word. Ids and counts only.
---

# relic-trace

Drives the `relic` plugin: relic5 sessions become traces, relic5 memory notes become documents, all in ONE private space.
Nothing is deleted.

## Reaching the plugin

- **MCP** (`oracle_relic`) is stdio only (`remote: false`). The arra stdio MCP server must be started with
  `ORACLE_TENANT_TOKEN` set explicitly; call with `tenant: "<space>"` and `action`.
- **HTTP** otherwise:

```sh
curl -sS -H "Authorization: Bearer $ARRA_API_KEY" -H "X-Oracle-Tenant: relic" \
  -H "X-Oracle-Tenant-Token: $RELIC_SPACE_TOKEN" -H "Content-Type: application/json" \
  -X POST http://127.0.0.1:47778/api/plugins/relic/sessions/sync -d '{"apply":false}'
```

  The `Authorization` header is needed only when `ARRA_API_KEY` is set. Input goes in the JSON body, never the query.
- Never print the token.

## Steps

1. **status** first (`GET /api/plugins/relic/status`). If `spaceOk` is false, report `reason` and stop.
2. **adopt**: make sure the `adoptBefore` setting is set (the older tool's last run). Dry run, then apply on the user's word,
   repeated while `remaining > 0`. Report the `leftInDefault` and `suspiciousMissing` counts to the lead: those rows still
   hold the older tool's text in the default space, and this plugin cannot move or rewrite them.
3. **sync_sessions**: dry run, then apply on the user's word, repeated while `remaining > 0`.
4. **sync_memory**: dry run, then apply on the user's word.
5. Use `sample: true` only when the user asks: the samples land in this transcript.
6. Report ids and counts only.

## Never

- apply without asking;
- name `default` or `*` as the space;
- re-run the retired tool;
- paste session or note text;
- turn on vectors.
