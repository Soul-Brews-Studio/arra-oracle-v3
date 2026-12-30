/** `masterOnly` where nothing reads it, or spelled another way, would leave a route open that its author closed: such a plugin.json does not load. */
type Block = Record<string, unknown>;
const KEY = 'masterOnly';
const isBlock = (value: unknown): value is Block => typeof value === 'object' && value !== null && !Array.isArray(value);

export function assertMasterOnlySpelling(manifest: Block): void {
  const misplaced = Object.keys(manifest).find((key) => sounds(key));
  if (misplaced) throw new Error(`${misplaced} at the top of plugin.json does nothing: set ${KEY} on api, server, or each entry of apiRoutes, proxy and mcpTools`);
  for (const name of ['api', 'server', 'apiRoutes', 'proxy', 'mcpTools']) {
    for (const block of [manifest[name]].flat()) {
      const wrong = isBlock(block) && Object.keys(block).find((key) => sounds(key) && key !== KEY);
      if (wrong) throw new Error(`${name}.${wrong} is not read: it is spelled ${KEY}`);
    }
  }
}
const sounds = (key: string) => key.replace(/[^a-z]/gi, '').toLowerCase() === KEY.toLowerCase();
