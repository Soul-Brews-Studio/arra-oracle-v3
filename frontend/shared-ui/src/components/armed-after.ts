/**
 * A button that must not take a click meant for something else: it is ready only after the page has been in front for a
 * while. Coming to the front (window focus, tab or page shown) starts the wait again, and so does every press or key while
 * it is not ready, so it takes a quiet second. `ready()` is asked in the click itself, so
 * it does not wait for a render.
 */
export const ARM_MS = 1000;

export function armedAfter(onChange: (armed: boolean) => void, ms = ARM_MS): { ready: () => boolean; stop: () => void } {
  let since = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const restart = () => {
    clearTimeout(timer);
    since = performance.now();
    onChange(false);
    timer = setTimeout(() => onChange(true), ms);
  };
  const ready = () => performance.now() - since >= ms;
  const press = () => { if (!ready()) restart(); };
  restart();
  window.addEventListener('pageshow', restart);
  window.addEventListener('pointerdown', press, true);
  window.addEventListener('keydown', press, true);
  window.addEventListener('focus', restart);
  document.addEventListener('visibilitychange', restart);
  return {
    ready,
    stop: () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', restart);
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('focus', restart);
      document.removeEventListener('visibilitychange', restart);
    },
  };
}
