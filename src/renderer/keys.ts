import { type Command, shortcuts } from '../shared/commands';

const names: Record<string, string> = { Up: 'arrowup', Down: 'arrowdown' };

/** Finds the command for a key press, so shortcuts work the same on every system. */
export function commandFor(event: KeyboardEvent, isMac: boolean): Command | null {
  const main = isMac ? event.metaKey : event.ctrlKey;
  const other = isMac ? event.ctrlKey : event.metaKey;
  // Alt Gr types characters on some keyboards, and Windows reports it as Ctrl+Alt.
  if (other || event.getModifierState('AltGraph')) return null;
  // Option on a Mac changes the character, so numbers are matched by where they are.
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(event.code)?.[1];
  const key = digit && main ? digit : event.key.toLowerCase();

  for (const [command, shortcut] of Object.entries(shortcuts)) {
    const parts = shortcut!.split('+');
    const wanted = parts.pop()!;
    if (key !== (names[wanted] ?? wanted.toLowerCase())) continue;
    if (main !== parts.includes('CmdOrCtrl')) continue;
    if (event.altKey !== parts.includes('Alt')) continue;
    if (event.shiftKey !== parts.includes('Shift')) continue;
    return command as Command;
  }
  if (main && !event.altKey) {
    // Two everyday extras: Ctrl+Y on Windows, and plus without Shift for zooming in.
    if (key === 'y' && !isMac) return 'redo';
    if (key === '+') return 'zoom-in';
  }
  return null;
}
