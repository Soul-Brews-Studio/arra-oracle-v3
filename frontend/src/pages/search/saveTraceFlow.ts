// The "Save as trace" state machine, apart from React so it can be tested: idle -> saving -> saved | error.
export type SaveTraceState = { status: 'idle' } | { status: 'saving' } | { status: 'saved'; traceId: string } | { status: 'error'; message: string };

export type Saver = () => Promise<string>;

/**
 * One save. A second call while saving or after saved does nothing, so one click makes one trace (the button is
 * disabled while saving too, but a fast double click can land before React re-renders). After an error it may retry.
 */
export async function runSave(get: () => SaveTraceState, set: (state: SaveTraceState) => void, saver: Saver): Promise<void> {
  const status = get().status;
  if (status === 'saving' || status === 'saved') return;
  set({ status: 'saving' });
  try {
    set({ status: 'saved', traceId: await saver() });
  } catch (error) {
    set({ status: 'error', message: error instanceof Error ? error.message : String(error) });
  }
}
