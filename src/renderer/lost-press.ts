/** What says that only this button is held: the main one, the middle one, then the right one. */
const onlyHeld = [1, 4, 2];

/**
 * When something's dragged and dropped, Safari never says that the press it started with has ended. It
 * then takes the next press to be part of the same one, and only says that the pointer moved. (WebKit bugs
 * 222632 and 202287.) This says what other browsers do, so the first press after a drop isn't lost.
 */
export function watchLostPresses(): void {
  if (!navigator.vendor.startsWith('Apple')) return;
  let last: PointerEvent | null = null;
  window.addEventListener('pointerdown', (event) => (last = event), true);
  window.addEventListener(
    'dragstart',
    (event) => {
      const press = last;
      // By then it's clear whether it can be dragged.
      setTimeout(() => {
        if (event.defaultPrevented || press?.pointerType !== 'mouse') return;
        const { pointerId, pointerType, isPrimary } = press;
        event.target?.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId, pointerType, isPrimary }));
      });
    },
    true,
  );
  window.addEventListener(
    'pointermove',
    (event) => {
      if (event.buttons === 0 || event.buttons !== onlyHeld[event.button]) return;
      event.stopImmediatePropagation();
      const isUsual = event.target?.dispatchEvent(new PointerEvent('pointerdown', event));
      // Whatever stops a press also stops what a mouse usually does with it, which comes next.
      if (!isUsual) window.addEventListener('mousedown', stop, { capture: true, once: true });
    },
    true,
  );
}

function stop(event: Event): void {
  event.preventDefault();
  event.stopImmediatePropagation();
}
