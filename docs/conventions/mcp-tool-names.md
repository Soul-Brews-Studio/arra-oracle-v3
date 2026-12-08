# Convention: MCP tool names

One rule for every tool arra serves, so a name tells you where the tool comes from. Pinned by
`tests/build/mcp-tool-names.test.ts`.

| kind | name | example | in Claude Code |
|---|---|---|---|
| core tool | `oracle_<verb>[_<noun>]` | `oracle_search`, `oracle_tier_set` | `mcp__arra-delta__oracle_search` |
| plugin tool | `oracle_<plugin-noun>_<verb>` | `oracle_thread_read`, `oracle_schedule_add` | same prefix |
| paired oracle's tool | `<peer>__<tool without oracle_>` | `neo__search`, `athena__ask` | `mcp__arra-delta__neo__search` |
| the guide | `____IMPORTANT` | — | the one exception: it sorts first on purpose |

Rules:
- Characters: lowercase `a-z`, `0-9`, `_` only (the Claude API allows `^[a-zA-Z0-9_-]{1,64}$`; we use the
  strict subset). No dots, no hyphens, no capitals.
- Local tools always start `oracle_`; a peer tool never does. That is how the two can never clash.
- `__` (double underscore) only separates a peer from its tool. A local tool never contains `__`.
- Peer name: the paired oracle's name in lowercase with `-oracle` cut off (`neo-oracle` → `neo`), `a-z 0-9` only.
- Length: the whole name Claude shows (`mcp__<server>__<name>`) stays within 64. For arra-delta that leaves 47; a longer
  peer tool name ends in `_` + a 6-char hash.
- The same name always means the same tool; a second peer with a taken name is refused at pairing, never renamed.

Why (Nat, 2026-12-08): "when pair with neo-oracle it should have mcp_neo_xxx … it should be a convention".
The `mcp__` part comes from Claude Code itself, so arra's names do not repeat it.
