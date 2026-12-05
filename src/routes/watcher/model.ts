import { fileWatcherService, type FileWatcherControl } from '../../services/file-watcher.ts';

/** What the watcher routes take: the service they drive (the process-wide watcher by default). */
export type WatcherOptions = { service?: FileWatcherControl };

type StatusSetter = { status?: number | string };

export function watcherService(options: WatcherOptions = {}): FileWatcherControl {
  return options.service ?? fileWatcherService;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error || 'Watcher operation failed');
}

export function safeWatcherCall<T>(set: StatusSetter, action: () => T): T | { error: string } {
  try {
    return action();
  } catch (error) {
    set.status = 500;
    return { error: errorMessage(error) };
  }
}
