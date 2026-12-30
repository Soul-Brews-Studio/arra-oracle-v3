/**
 * Short confirm sounds for the arrow shortcuts (Nat 2026-12-21: "อาจจะต้องมีเสียง confirm กันหน่อยไหม"). Made with the Web Audio API,
 * no files. A key press is a user gesture, so the browser lets it play. Off with localStorage `arra:shortcut-sound` = "off"
 * (the Settings mode card has the switch).
 */
export const SOUND_KEY = 'arra:shortcut-sound';
let ctx: AudioContext | null = null;

export function soundOn(): boolean {
  try { return globalThis.localStorage?.getItem(SOUND_KEY) !== 'off'; } catch { return true; }
}

function tones(freqs: number[], step: number, volume: number): void {
  if (!soundOn()) return;
  try {
    const Ctor = (globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
      ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx ??= new Ctor();
    const t0 = ctx.currentTime;
    freqs.forEach((f, i) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      const at = t0 + i * step;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + step * 1.6);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(at);
      osc.stop(at + step * 1.7);
    });
  } catch { /* no audio: the burst still shows */ }
}

/** A quiet tick once a sequence is clearly under way (its third key). */
export const playTick = () => tones([1046], 0.05, 0.03);
/** Done: rising for "more" (Advanced, sidebar), falling for "less" (Oracle, header). */
export const playConfirm = (rising: boolean) => tones(rising ? [659, 880, 1319] : [1319, 880, 659], 0.085, 0.07);
