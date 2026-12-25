/**
 * One vault sync at a time: a lock file in the data dir, taken over when the process that made it is gone. Under another name it is a lock of something else
 * (src/own/again-look.ts).
 */
import fs from 'fs';
import path from 'path';
import { ORACLE_DATA_DIR } from '../config.ts';

type SyncLock = { path: string; release: () => void };

const SYNC_LOCK_FILE = 'vault-sync.lock';

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === 'EPERM';
  }
}

function parseLock(raw: string): { pid: number | null; timestamp: string | null } {
  try {
    const parsed = JSON.parse(raw) as { pid?: unknown; timestamp?: unknown };
    return {
      pid: typeof parsed.pid === 'number' ? parsed.pid : null,
      timestamp: typeof parsed.timestamp === 'string' ? parsed.timestamp : null,
    };
  } catch {
    const pidMatch = raw.match(/pid[:=]\s*(\d+)/i);
    const tsMatch = raw.match(/timestamp[:=]\s*([^\n]+)/i);
    return {
      pid: pidMatch ? Number(pidMatch[1]) : null,
      timestamp: tsMatch?.[1]?.trim() ?? null,
    };
  }
}

export function acquireSyncLock(name = SYNC_LOCK_FILE): SyncLock {
  fs.mkdirSync(ORACLE_DATA_DIR, { recursive: true });
  const lockPath = path.join(ORACLE_DATA_DIR, name);

  if (fs.existsSync(lockPath)) {
    const existing = parseLock(fs.readFileSync(lockPath, 'utf-8'));
    if (existing.pid && isPidAlive(existing.pid)) {
      throw new Error(`[Vault] Sync already running by PID ${existing.pid} (lock: ${lockPath})`);
    }
    fs.rmSync(lockPath, { force: true });
  }

  const lock = { pid: process.pid, timestamp: new Date().toISOString() };
  fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, { flag: 'wx' });

  return {
    path: lockPath,
    release: () => {
      if (!fs.existsSync(lockPath)) return;
      const current = parseLock(fs.readFileSync(lockPath, 'utf-8'));
      if (current.pid === process.pid) fs.rmSync(lockPath, { force: true });
    },
  };
}
