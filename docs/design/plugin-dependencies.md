# Plugin dependencies (#3162, epic #3128)

`depends` in `plugin.json` names the plugins a plugin needs. It orders loading, gates `host.plugins.call`, and now
decides whether the plugin runs at all: **a plugin that cannot have what it needs is degraded and mounts nothing.**

## Writing it

```json
"depends": ["viz-data"]
"depends": ["viz-data", { "arra-sessions": ">=26.12.8" }]
"depends": { "viz-data": "*", "arra-sessions": ">=26.12.8" }
```

A name alone takes any version. `depends` stays the list of names everywhere it is read (`host.plugins.call`, the catalog,
the API); the ranges ride beside it as `dependRanges: { name: range }`. A bad name or a range nobody can read makes the
manifest invalid (the plugin is skipped with a warning, like any bad manifest).

Core built-ins (`viz-data`, `knowledge`, `search`, `dashboard`, `admin`, `pulse`, `hub`, `oracle-dig`: `src/catalog/builtin.ts`)
count as present at arra's own version (`package.json`), so `views` depending on `viz-data` loads clean.

## Ranges over CalVer

Versions are `yy.m.d-alpha.HMM`, valid semver, ordered `26.12.8-alpha.1436` < `26.12.8-alpha.1437` < `26.12.9-alpha.100`.
`Bun.semver.satisfies` keeps every prerelease out of a plain range (`>=26.12.8` is false for arra itself), so
`src/plugins/dependency-spec.ts` reads ranges by the day: a bound with no prerelease tag compares `yy.m.d` only (`>=26.12.8`
holds for every alpha of that day and after; `<26.12.9` does not hold for `26.12.9-alpha.100`), a bound with a tag
(`>=26.12.8-alpha.1437`) compares the whole version. Forms: `>= > <= < =`, `^`, `~`, `26.12.x`, `26.x`, `*`, space for and,
`||` for or.

## What degrades a plugin (`src/plugins/dependency-resolver.ts`)

| Reason | Status text |
|---|---|
| missing | `missing dependency "x" (not installed; no plugin of that name is known)` |
| off | `dependency "x" is off (turned off)` (an installed plugin, or a built-in, the catalog has off) |
| out of range | `needs x >=26.12.9, but x is 26.12.8-alpha.1437` |
| dependency degraded | `dependency "x" is degraded: <its reason>`: transitive, however deep |
| cycle | `dependency cycle: a -> b -> a`: every plugin in the loop is refused; a self-dependency is a loop of one |

Degraded means the same as an `sdk` it does not satisfy: no routes, MCP tools, menu, server or init, status `degraded`
with the reason in `GET /api/plugins`, never a target of `host.plugins.call`. A dependency that fails after the plugins
were sorted (its migration, its `init`) degrades its dependents then; a route already built answers 503 with the reason.
The catalog (`oracle_plugins`) says the same in `why` and keeps the plugin's pages and tabs off.

## Install resolves them (`src/catalog/install-plan.ts`)

`POST /api/plugins/install` and `oracle_plugin_install` read the cloned `plugin.json`, then for each name in `depends`: a
built-in or installed plugin is checked against its range; one that is missing is found by name in the plugin indexes
(`arra-plugins` `index.json`, `depends` optional per entry), cloned, and walked in turn. Everything is cloned and checked
before anything moves into the install dir, so a failure leaves nothing half installed: a dependency in no index (404), a
version outside its range, a cycle, a repo whose `plugin.json` has another name (409). The answer adds
`added: [{ name, version, dir, enabled, source }]` (dependencies first) and `off: [...]` for installed dependencies that are
off (`warning` says so). Dependencies start off like any install, or on together with `enable: true`.

## Taking one away

Switching a plugin off (`POST /api/plugins/catalog/:name`, `POST /api/plugins/:name/toggle`, `oracle_plugin_set`) or
uninstalling it (`POST /api/plugins/uninstall`, `oracle_plugin_uninstall`) is refused with 409 and `dependents: [...]` while a
plugin that is on depends on it, unless `force: true`. After a forced uninstall, off dependents are listed as `orphaned`.

## Where it shows

`GET /api/plugins` entries carry `depends`, `dependRanges` and `dependents` (the loaded plugins that list it).
`GET /api/plugins/catalog` and `oracle_plugins` carry `depends`, `dependRanges`, `dependents` (every plugin that lists it, on
or off), and `needs: ... ; needed by: ...` in the outline. `GET /api/plugins/available` rows carry `depends` and
`dependRanges` from the index. The index check (`arra-plugins/check.ts`) validates `depends`.
