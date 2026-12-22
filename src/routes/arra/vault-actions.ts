/**
 * /api/arra share · sync · snapshot — the vault half of #3110 (owner-only); the routes are share.ts, sync.ts, snapshots.ts, snapshot-action.ts, vault-dispatch.ts.
 */

import path from 'path';
import { t } from 'elysia';
import { snapshotFileOrThrow } from '@/arra/snapshot-confine.ts';
import { sqlite } from '@/db/index.ts';
import { readConfig, readHubs } from '@/arra/state.ts';
import { listSnapshots } from '@/arra/status.ts';
import { applySnapshot, createSnapshot, pullSnapshotFromDir, pushSnapshotToDir, snapshotDir } from '@/arra/snapshot.ts';
import { noteFrom, shareToVault, syncVault, type ShareInput } from '@/arra/vault.ts';
import { vectorModels } from '@/arra/models.ts';
import { pullSnapshotFromHub, pushSnapshotToHub, shareToHub, syncHub } from '@/arra/hub-client.ts';
import { failed } from './guard.ts';

export const ShareBody = t.Object({
  id: t.Optional(t.String()),
  file: t.Optional(t.String()),
  text: t.Optional(t.String()),
  title: t.Optional(t.String()),
  vault: t.Optional(t.String()),
  concepts: t.Optional(t.Array(t.String())),
});

/** Pull every connected vault (git) and every joined hub (HTTP); index both as hub:<name>. */
export async function syncAll(vault?: string) {
  const want = (name: string) => !vault || name === vault.replace(/^hub:/, '');
  const models = vectorModels();
  const vaults = (readConfig()?.vaults ?? []).filter((v) => want(v.name)).map((v) => syncVault(sqlite, v, models));
  const hubs = await Promise.all(readHubs().filter((h) => want(h.name)).map((h) => syncHub(sqlite, h, models)));
  return { ok: true, vaults, hubs };
}

const isJoinedHub = (target?: string) => !!target && readHubs().some((h) => h.name === target.replace(/^hub:/, ''))
  && !(readConfig()?.vaults ?? []).some((v) => v.name === target.replace(/^hub:/, ''));

/** Into a local vault checkout (git commit), or through a joined hub's door. */
export async function shareNote(body: ShareInput) {
  if (isJoinedHub(body.vault)) {
    const note = noteFrom(sqlite, body);
    return { ok: true, ...(await shareToHub(body.vault!, { title: note.title, text: note.body, concepts: note.concepts })) };
  }
  return { ok: true, shared: shareToVault(sqlite, body) };
}

export const isBareSnapshotName = (src: string) => src === path.basename(src) && src.endsWith('.tar.zst');

export async function snapshotAction(action: string, body: { vault?: string; dest?: string; src?: string; file?: string }) {
  if (action === 'create') return { ok: true, snapshot: createSnapshot(sqlite, { vault: body.vault }) };
  if (action === 'push') {
    if (!body.dest) throw new Error('snapshot push needs dest (a folder or hub:<name>)');
    if (body.dest.startsWith('hub:')) return { ok: true, pushed: await pushSnapshotToHub(body.dest, body.file) };
    return { ok: true, pushed: pushSnapshotToDir(body.dest, body.file) };
  }
  if (action === 'pull') {
    if (!body.src) throw new Error('snapshot pull needs src (a folder, a .tar.zst file, or hub:<name>)');
    // a bare name is a snapshot in this node's own snapshots folder; a folder or file path is the CLI route's (vault-dispatch refuses it)
    const result = body.src.startsWith('hub:') ? await pullSnapshotFromHub(body.src)
      : isBareSnapshotName(body.src) ? applySnapshot(path.join(snapshotDir(), snapshotFileOrThrow(body.src, undefined, 'pull')), undefined, body.vault)
      : body.src.endsWith('.tar.zst') ? applySnapshot(body.src, undefined, body.vault) : pullSnapshotFromDir(body.src, undefined, body.vault);
    return { ok: result.matched, pull: result };
  }
  if (action === 'list') return { ok: true, dir: snapshotDir(), snapshots: listSnapshots() };
  throw new Error(`unknown snapshot action: ${action} (create, push, pull, list)`);
}

export const SnapshotBody = t.Object({
  vault: t.Optional(t.String()),
  dest: t.Optional(t.String()),
  src: t.Optional(t.String()),
  file: t.Optional(t.String()),
});
