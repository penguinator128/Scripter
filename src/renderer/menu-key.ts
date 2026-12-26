import { openMenuOn } from './long-press';

const askedWithKeys = new WeakSet<Event>();

/** Whether a menu was asked for with the keyboard. It's about whatever you're on then, not what the pointer happens to be over. */
export function isFromKeys(event: MouseEvent | { nativeEvent: MouseEvent }): boolean {
  const asked = 'nativeEvent' in event ? event.nativeEvent : event;
  return asked.button === -1 || askedWithKeys.has(asked);
}

/**
 * The Menu key and Shift+F10 open the same menu as a right-click. Most browsers see to that by themselves,
 * but not all of them on a Mac, so if nothing's opened by the time you let go of the key, this does it.
 */
export function watchMenuKeys(): void {
  let waiting: string | null = null;
  const open = () => {
    const on = document.activeElement;
    if (waiting === null || !on || on === document.body) return;
    // The middle of what you're on, which is where browsers put it.
    const { left, top, width, height } = on.getBoundingClientRect();
    openMenuOn(on, left + width / 2, top + height / 2);
    waiting = null;
  };
  const stop = () => (waiting = null);
  // Whoever sent it, and whatever it says about itself.
  const come = (event: MouseEvent) => {
    if (waiting !== null) askedWithKeys.add(event);
    waiting = null;
  };
  const press = ({ key, shiftKey }: KeyboardEvent) => {
    waiting = key === 'ContextMenu' || (key === 'F10' && shiftKey) ? key : null;
  };
  // Windows only gets round to it once the key's been let go, so it has a moment to do that.
  const letGo = ({ key }: KeyboardEvent) => key === waiting && setTimeout(open, 40);
  window.addEventListener('keydown', press, true);
  window.addEventListener('keyup', letGo, true);
  window.addEventListener('contextmenu', come, true);
  for (const name of ['pointerdown', 'blur'] as const) window.addEventListener(name, stop, true);
}
