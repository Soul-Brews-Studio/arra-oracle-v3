/** What the embedder register / delete routes add to their answer after the stores reload. */
export function reloadResult(result: { reloaded?: number } | void): { reloaded?: number } {
  return typeof result?.reloaded === 'number' ? { reloaded: result.reloaded } : {};
}
