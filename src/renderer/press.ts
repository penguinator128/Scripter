/** What's waiting for the pointer to be let go. */
const waiting = new Set<() => void>();
let isPressing = false;

function release(): void {
  isPressing = false;
  const ready = [...waiting];
  waiting.clear();
  for (const act of ready) act();
}
window.addEventListener('pointerdown', () => (isPressing = true), true);
window.addEventListener('pointerup', release, true);
window.addEventListener('pointercancel', release, true);
window.addEventListener('blur', ({ target }) => target === window && release(), true);

/**
 * Does something once whatever you're pressing has been let go, or straight away if you aren't. Leaving
 * a box by clicking a button can change what's above the button, and if it moves before you let go the
 * click's lost.
 */
export function afterPress(act: () => void): void {
  if (isPressing) waiting.add(act);
  else act();
}
