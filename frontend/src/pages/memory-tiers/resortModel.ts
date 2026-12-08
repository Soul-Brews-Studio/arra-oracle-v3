import type { ResolveMove, TiersClient } from '../../api/tiers';

/** What the "Re-sort existing notes?" bar shows. */
export type ResortState =
  | { step: 'ask' }
  | { step: 'working' }
  | { step: 'preview'; moves: ResolveMove[] }
  | { step: 'done'; count: number }
  | { step: 'error'; why: string };

/** One press of Preview (dry_run) or Apply: the state the bar moves to. Nothing is moved unless `dryRun` is false. */
export async function runResort(client: Pick<TiersClient, 'resolve'>, dryRun: boolean): Promise<ResortState> {
  try {
    const result = await client.resolve(dryRun);
    if (dryRun) return { step: 'preview', moves: result.moves };
    return { step: 'done', count: result.applied ?? result.moves.reduce((n, move) => n + move.count, 0) };
  } catch (cause) {
    return { step: 'error', why: cause instanceof Error ? cause.message : String(cause) };
  }
}
