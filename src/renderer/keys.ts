import type { Command } from '../shared/commands';
import { keysFrom, type Shortcuts } from '../shared/shortcuts';

/** Finds the command for a key press, so shortcuts work the same on every system. */
export function commandFor(event: KeyboardEvent, isMac: boolean, shortcuts: Shortcuts): Command | null {
  // Alt Gr types characters on some keyboards, and Windows reports it as Ctrl+Alt.
  if (event.getModifierState('AltGraph')) return null;
  const keys = keysFrom(event, isMac);
  if (!keys) return null;
  for (const [command, shortcut] of Object.entries(shortcuts)) if (shortcut === keys) return command as Command;
  // Two everyday extras: Ctrl+Y on Windows, and plus with Shift for zooming in.
  if (keys === 'CmdOrCtrl+Y' && !isMac) return 'redo';
  return keys === 'CmdOrCtrl+Shift+=' ? 'zoom-in' : null;
}
