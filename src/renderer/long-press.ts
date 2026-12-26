import { isAppleTouch } from '../shared/platform';
import { steady } from './device';

const longEnough = 500;
/** Holding these down already means something, such as picking up a scene or selecting words. */
const ownHolds = '[draggable=true], input, textarea, select, a, [contenteditable=true], .popup-menu';

/** Opens the same menu as a right-click would. A browser gives −1 as the button when it's from the keyboard. */
export function openMenuOn(element: Element, x: number, y: number, isFromKeys = false): boolean {
  const button = isFromKeys ? -1 : 0;
  return !element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button }));
}

/** Holding your finger on something opens its menu. Other touch screens do this by themselves, but an iPad and an iPhone don't. */
export function watchLongPresses(): void {
  if (!isAppleTouch) return;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let start: PointerEvent | null = null;
  const stop = () => {
    clearTimeout(waiting);
    start = null;
  };
  const press = (event: PointerEvent) => {
    stop();
    const target = event.target as Element;
    if (event.pointerType !== 'touch' || !event.isPrimary || target.closest(ownHolds)) return;
    start = event;
    waiting = setTimeout(() => {
      const { clientX: x, clientY: y, pointerId } = event;
      stop();
      if (!openMenuOn(target, x, y)) return;
      // It isn't the start of a drag any more, and letting go isn't a click.
      target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId, pointerType: 'touch' }));
      const ignore = (click: Event) => click.stopPropagation();
      window.addEventListener('click', ignore, { capture: true, once: true });
      window.addEventListener('pointerdown', () => window.removeEventListener('click', ignore, true), { capture: true, once: true });
    }, longEnough);
  };
  const move = ({ clientX, clientY }: PointerEvent) => {
    if (start && Math.hypot(clientX - start.clientX, clientY - start.clientY) > steady()) stop();
  };
  // Scrolling what you're holding isn't a long press. Something else can move by itself in the meantime.
  const scroll = ({ target }: Event) => {
    if (start && (target as Node).contains(start.target as Node)) stop();
  };
  window.addEventListener('pointerdown', press, true);
  window.addEventListener('pointermove', move, true);
  window.addEventListener('scroll', scroll, true);
  for (const name of ['pointerup', 'pointercancel'] as const) window.addEventListener(name, stop, true);
}
