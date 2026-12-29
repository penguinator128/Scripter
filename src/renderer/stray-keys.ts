/** Keys that move a cursor, rather than changing any words. */
const moves = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

/**
 * Safari sends keys to wherever the cursor was last, even once you've gone on to a button somewhere else.
 * A letter would end up in the script, and an arrow would take you back to it. This leaves both alone, the
 * way every other browser does.
 */
export function watchStrayKeys(): void {
  window.addEventListener(
    'beforeinput',
    (event) => {
      const { target } = event;
      if (target instanceof HTMLElement && target.isContentEditable && !target.contains(document.activeElement)) event.preventDefault();
    },
    true,
  );
  if (!navigator.vendor.startsWith('Apple')) return;
  // After everything else has had its turn, so whatever an arrow's for still happens.
  window.addEventListener('keydown', (event) => {
    const on = document.activeElement;
    if (!moves.has(event.key) || !(on instanceof HTMLElement)) return;
    if (!on.isContentEditable && !on.matches('input, select, textarea')) event.preventDefault();
  });
}
