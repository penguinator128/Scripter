export interface Follower {
  /** Where the pointer is now. It's also called when the page scrolls under a pointer that's keeping still. */
  move: (x: number, y: number) => void;
  /** It was let go somewhere else. */
  drop: () => void;
  /** It was let go right where it started. */
  click?: () => void;
  /** Escape was pressed, or the computer took over. */
  cancel: () => void;
}

/** How far the pointer goes before it's a drag and not a click. */
const slack = 4;
/** How near the top or the bottom of the page starts it moving. */
const edge = 36;

/**
 * Follows a pointer from when it's pressed until it's let go, however far it goes, and keeps the page
 * moving while it's held near the top or bottom. With `isLoose`, a click is enough to pick something up, and
 * the next click puts it down, for when holding a button is awkward.
 */
export function followPointer(desk: HTMLElement, start: PointerEvent, follower: Follower, isLoose = false): void {
  let [x, y] = [start.clientX, start.clientY];
  let pointer = start.pointerId;
  let isDragged = false;
  let isDown = true;
  let frame = 0;

  const move = (event: PointerEvent) => {
    if (isDown && event.pointerId !== pointer) return;
    [x, y] = [event.clientX, event.clientY];
    if (!isDragged && Math.hypot(x - start.clientX, y - start.clientY) >= slack) {
      isDragged = true;
      // Nothing it passes over lights up on the way.
      if (isDown) desk.setPointerCapture(pointer);
    }
    if (isDragged) follower.move(x, y);
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== pointer || !isDown) return;
    // The last bit of a quick drag can arrive with letting go.
    move(event);
    if (!isDragged && isLoose) {
      isDown = false;
      return;
    }
    stop();
    if (isDragged) ignoreClick();
    follower[isDragged ? 'drop' : 'click']?.();
  };
  const press = (event: PointerEvent) => {
    if (isDown) return;
    // It's only being put down here, so it isn't a click on whatever's there.
    event.preventDefault();
    event.stopPropagation();
    isDown = true;
    isDragged = true;
    pointer = event.pointerId;
    move(event);
  };
  const cancel = () => {
    stop();
    follower.cancel();
  };
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  };
  const keepMoving = () => {
    frame = requestAnimationFrame(keepMoving);
    const { top, bottom } = desk.getBoundingClientRect();
    const past = y < top + edge ? y - top - edge : y > bottom - edge ? y - bottom + edge : 0;
    if (!past || !isDragged) return;
    const before = desk.scrollTop;
    desk.scrollTop += Math.max(-edge, Math.min(edge, past)) / 4;
    if (desk.scrollTop !== before) follower.move(x, y);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('pointerdown', press, true);
    window.removeEventListener('keydown', key, true);
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('pointerdown', press, true);
  window.addEventListener('keydown', key, true);
  frame = requestAnimationFrame(keepMoving);
}

/** Letting go of something is followed by a click on whatever's there, which isn't one you meant. */
function ignoreClick(): void {
  const ignore = (event: MouseEvent) => event.stopPropagation();
  window.addEventListener('click', ignore, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', ignore, true));
}
