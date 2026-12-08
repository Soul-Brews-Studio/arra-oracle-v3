/**
 * bunfig.toml preload: tests do not start plugin servers unless they ask (#3155).
 *
 * Every server that boots the app (a spawned `bun src/server.ts`, a proof server, a test that calls createStartedApp) autostarts
 * the `server` plugin of every plugin folder it can see, including the real ~/.maw/plugins. A test that ended its server badly
 * left those behind: 307 of them on one machine. Spawned servers inherit this environment, so one line covers them all.
 *
 * A test that needs a real plugin server turns it on for itself: `enablePluginServers()` from tests/helpers/plugin-servers.ts,
 * or `ARRA_PLUGIN_SERVERS: 'on'` in the env of the process it spawns.
 */
process.env.ARRA_PLUGIN_SERVERS ??= 'off';
