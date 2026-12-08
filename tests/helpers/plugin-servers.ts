/** Turn plugin servers on for one test file (the test preload switches them off, tests/preload-plugin-servers.ts). Returns the undo. */
export function enablePluginServers(): () => void {
  const previous = process.env.ARRA_PLUGIN_SERVERS;
  process.env.ARRA_PLUGIN_SERVERS = 'on';
  return () => {
    if (previous === undefined) delete process.env.ARRA_PLUGIN_SERVERS;
    else process.env.ARRA_PLUGIN_SERVERS = previous;
  };
}
