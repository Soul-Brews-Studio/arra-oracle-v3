# Studio menu, every level (2026-12-07)

The live header from `GET /api/menu/nav` on the dev server, and every third level a page draws inside itself
(read from the page code). Nat asked for the menu as an ASCII card rather than a Paper drawing.

```
╔══════════════════════════════════════════════════════════════════════════════════════════════╗
║  ARRA STUDIO MENU, EVERY LEVEL                    GET /api/menu/nav · dev · 2026-12-07 20:57 ║
║  8 pills · 38 tabs shown · 5 not shown · level 3 navigates in 4 places · 8 controls          ║
╚══════════════════════════════════════════════════════════════════════════════════════════════╝

 L1 PILL  L2 TRAY TAB       PATH                 L3 INSIDE THE PAGE                      MARK
 ──────────────────────────────────────────────────────────────────────────────────────────────
 ├─ OVERVIEW
 │    ├─ Summary            /
 │    ├─ Activity           /activity            ► Gaps · Searches · Learnings           (!)
 │    │                                            7 · 30 · 90 days                      ctl
 │    ├─ Pulse              /pulse
 │    ├─ Status             /status
 │    └─ Metrics            /tools/metrics
 ├─ SEARCH
 │    ├─ Search             /search  + /doc
 │    ├─ Ask                /ask
 │    ├─ Vector             /vector              ► Overview · Query · Documents · Index  (!)
 │    ├─ Compare methods    /playground
 │    └─ Compare models     /compare               Vector · Hybrid · FTS                 ctl
 ├─ MEMORY
 │    ├─ Map                /map                   spheres · points (auto)               ctl
 │    │  (Planets)          /map?view=planets      view of Map, plugin                   OFF
 │    │  (Map 3D)           /map?view=map3d        view of Map, plugin                   OFF
 │    │  (Graph 3D)         /map?view=graph3d      view of Map, plugin                   OFF
 │    │  - - Brain - -      ?                      maw brain installed, no tab yet       - -
 │    ├─ Canvas             /canvas              ► cube galaxy torus graph3d             (!)
 │    │                                            solar wave map3d   (7, ?plugin=)
 │    ├─ Tiers              /memory
 │    ├─ Learn              /learn
 │    └─ Dig                /oracle-dig  + /dig    Live · Fixture                        ctl
 ├─ WORKSPACE
 │    ├─ Forum              /forum                 thread status                         ctl
 │    ├─ Fleet log          /fleet-log             Live · Fixture                        ctl
 │    │  (Feed)             /feed                  unticked in Menu editor               hid
 │    └─ (Schedule)         /schedule              unticked in Menu editor               hid
 ├─ HISTORY
 │    ├─ Traces             /traces              ► sidebar repeats this tray + Schedule  (!)
 │    ├─ Sessions           /sessions
 │    ├─ Evolution          /evolution             the same sidebar                      dup
 │    ├─ Superseded         /superseded            the same sidebar                      dup
 │    └─ Handoff            /handoff               the same sidebar                      dup
 ├─ HUB                                          level 3 until today; now the tray       OK
 │    ├─ Status             /hub
 │    ├─ Topology           /hub?tab=topology
 │    ├─ Nodes              /hub?tab=nodes
 │    ├─ History            /hub?tab=history
 │    ├─ Search             /hub?tab=search
 │    ├─ Graph              /hub?tab=graph
 │    ├─ Ontology           /hub?tab=ontology
 │    └─ Invite             /hub?tab=invite
 ├─ PLUGINS                                      ARRA Oracle moved here from Hub         OK
 │    ├─ Plugins            /plugins
 │    └─ ARRA Oracle        /plugins/arra
 └─ SETTINGS
      ├─ Access             /settings
      ├─ Menu editor        /menu
      ├─ MCP tools          /tools/mcp             All · Core · Plugin                   ctl
      ├─ Tools config       /tools/config
      ├─ Storage            /storage
      └─ Export             /export                This oracle · Oracle v2               ctl

  1 ─ FLATTEN: a third level that moves you somewhere
    Vector      4 sub-routes      ► menu tabs, as Hub did today (/vector/search ...)
    Activity    3 cards           ► ?tab= menu tabs
    Canvas      7-way chooser     ► out to the demo-viz plugin; its views become tabs
    History     sidebar copy      ► delete; the tray already lists them

  2 ─ KEEP: a control changes what the page shows, not where you are (8 of them)

  (!) level 3 that navigates   ctl control or filter   OFF plugin switched off
  hid unticked in Menu editor  dup same links twice    - - planned, not built
  match: path or under it · ?key=value must match · most specific wins
```

Hub was the last page that drew its own tabs into the header; it now has 8 menu tabs. Four places still hide a
third level that moves you somewhere: Vector's four routes, Activity's three cards, Canvas's seven-way chooser,
and a History sidebar that repeats the tray on four pages and still links Schedule, which the Menu editor hides.
Planets, Map 3D and Graph 3D are switched off as plugins right now, so Memory shows 5 tabs, not 8. The maw brain
plugin is installed and on, with no tab yet.

Drawn by column position, widths checked (96 columns, no double-width characters) · plugins design
`everything-is-a-plugin.md` · menu rules `src/catalog/nav-build.ts`

Note 2026-12-08 (#3144): the four map rows (Map, Planets, Map 3D, Graph 3D) are now the tabs of the installed plugin `views`
(`Soul-Brews-Studio/arra-views`), not of the baked default; their saved ids were rewritten by `src/catalog/migrate-views.ts`.
