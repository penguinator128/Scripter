import { openMenuOn } from './long-press';

/** Whether a menu was asked for with the keyboard. It's about whatever you're on then, not what the pointer happens to be over. */
export const isFromKeys = ({ button }: { button: number }): boolean => button === -1;

/**
 * The Menu key and Shift+F10 open the same menu as a right-click. Most browsers see to that by themselves,
 * but never on a Mac, so if nothing's opened by the time you let go of the key, this does it.
 */
export function watchMenuKeys(): void {
  let waiting: string | null = null;
  const open = () => {
    const on = document.activeElement;
    if (waiting === null || !on || on === document.body) return;
    waiting = null;
    // The middle of what you're on, which is where browsers put it.
    const { left, top, width, height } = on.getBoundingClientRect();
    openMenuOn(on, left + width / 2, top + height / 2, true);
  };
  const stop = () => (waiting = null);
  const press = ({ key, shiftKey }: KeyboardEvent) => {
    waiting = key === 'ContextMenu' || (key === 'F10' && shiftKey) ? key : null;
  };
  // Windows only gets round to it once the key's been let go, so it has a moment to do that.
  const letGo = ({ key }: KeyboardEvent) => key === waiting && setTimeout(open, 40);
  window.addEventListener('keydown', press, true);
  window.addEventListener('keyup', letGo, true);
  for (const name of ['contextmenu', 'pointerdown', 'blur'] as const) window.addEventListener(name, stop, true);
}
