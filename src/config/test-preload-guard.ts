/**
 * bun reads only the bunfig.toml of the folder it is started in, so `bun test` from any other folder runs no preload: the test
 * then works with the data dir, notes folder, database and server of the shell (#3481; a live notes folder got over a thousand
 * made-up files that way). Code that resolves one of those calls this first. Outside `bun test` it does nothing.
 */
const TEST_FILE = /[._](test|spec)\.[cm]?[jt]sx?$/;

export function assertTestPreload(main: string | undefined = globalThis.Bun?.main): void {
  if (!main || !TEST_FILE.test(main) || (globalThis as unknown as Record<symbol, boolean>)[Symbol.for('arra.tests.preload')]) return;
  throw new Error(`bun test runs without the test preload (${main}): it would use the real data of this shell. Run it from the repo root.`);
}
