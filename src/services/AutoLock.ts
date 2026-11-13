// Locks the app after time in the background or without use (Build F1a, decided 2026-11-13).

export const BACKGROUND_LOCK_MS = 5 * 60_000;
export const IDLE_LOCK_MS = 10 * 60_000;
const IDLE_CHECK_EVERY_MS = 15_000;

// Capture: `scroll` doesn't bubble, and lists scroll inside the page.
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'scroll'] as const;
const LISTENER_OPTIONS = { capture: true, passive: true } as const;

interface AutoLockOptions {
  onLock: () => void;
  now?: () => number;
  backgroundMs?: number;
  idleMs?: number;
}

/**
 * Background time is checked on return, since a phone may freeze the page meanwhile; coming
 * back counts as activity. Returns a function that stops watching.
 */
export function startAutoLock({
  onLock,
  now = () => Date.now(),
  backgroundMs = BACKGROUND_LOCK_MS,
  idleMs = IDLE_LOCK_MS,
}: AutoLockOptions): () => void {
  let lastActivity = now();
  let hiddenAt = document.visibilityState === 'hidden' ? now() : null;

  const onActivity = () => {
    lastActivity = now();
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = now();
      return;
    }
    const awayFor = hiddenAt === null ? 0 : now() - hiddenAt;
    hiddenAt = null;
    if (awayFor >= backgroundMs) lock();
    else onActivity();
  };

  const checkIdle = () => {
    if (document.visibilityState === 'hidden') return;
    if (now() - lastActivity >= idleMs) lock();
  };

  const timer = setInterval(checkIdle, IDLE_CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', onVisibilityChange);
  for (const type of ACTIVITY_EVENTS) document.addEventListener(type, onActivity, LISTENER_OPTIONS);

  function stop() {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    for (const type of ACTIVITY_EVENTS) document.removeEventListener(type, onActivity, LISTENER_OPTIONS);
  }

  function lock() {
    stop();
    onLock();
  }

  return stop;
}
