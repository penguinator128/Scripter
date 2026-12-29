import { type Command, commandList, isKnownCommand } from './commands';
import { isWebsite } from './platform';

/** Written the way Electron's menus write them. CmdOrCtrl is Command on a Mac and Ctrl elsewhere. */
export type Shortcuts = Partial<Record<Command, string>>;

/** The shortcuts in use: the usual ones, with the ones you've changed. */
export function shortcutsWith(changed: Record<string, string>): Shortcuts {
  const all: Shortcuts = {};
  for (const [command, { shortcut }] of Object.entries(commandList)) {
    const keys = changed[command] ?? shortcut;
    if (keys) all[command as Command] = keys;
  }
  return all;
}

export const usualShortcut = (command: Command) => (isKnownCommand(command) ? (commandList[command].shortcut ?? '') : '');

/** Another command that already has these keys. */
export function clashWith(keys: string, command: Command, all: Shortcuts): Command | null {
  const found = Object.entries(all).find(([other, used]) => used === keys && other !== command);
  return (found?.[0] as Command | undefined) ?? null;
}

type KeyPress = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>;

const names: Record<string, string> = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', ' ': 'Space',
};
/** Shift and Option change what these keys type, so they're known by where they are. */
const places: Record<string, string> = {
  Equal: '=', Minus: '-', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Backquote: '`', NumpadAdd: '=', NumpadSubtract: '-',
};

function keyName({ key, code, altKey, shiftKey }: KeyPress): string | null {
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
  if (digit) return digit;
  if (/^[a-z]$/i.test(key)) return key.toUpperCase();
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  if (letter && altKey) return letter;
  if (places[code] && (altKey || shiftKey || code.startsWith('Numpad'))) return places[code];
  if (/^F\d+$/.test(key) || /^(Home|End|PageUp|PageDown|Insert|Delete|Backspace|Enter|Tab|Escape)$/.test(key)) return key;
  return names[key] ?? (key.length === 1 ? key : null);
}

/** The keys being pressed, written as a shortcut. Null while only Shift and so on are down. */
export function keysFrom(event: KeyPress, isMac: boolean): string | null {
  const main = isMac ? event.metaKey : event.ctrlKey;
  // The other one isn't used for anything, so it never sets off a shortcut by accident.
  const key = (isMac ? event.ctrlKey : event.metaKey) ? null : keyName(event);
  if (!key) return null;
  return [main && 'CmdOrCtrl', event.altKey && 'Alt', event.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

/** Keys the computer or the browser needs, so Scripter never gets them. */
const kept = new Set([...['X', 'C', 'V', 'A', 'Q', 'W', 'H', 'M'].map((key) => `CmdOrCtrl+${key}`), 'F10', 'Shift+F10']);
const keptByBrowsers = new Set([...'NTW'].flatMap((key) => [`CmdOrCtrl+${key}`, `CmdOrCtrl+Shift+${key}`]));

/** Why these keys can't be a shortcut, or null when they're fine. */
export function reasonNot(keys: string, isMac: boolean): string | null {
  const parts = keys.split('+');
  const key = parts.at(-1)!;
  if (kept.has(keys) || key === 'Tab' || key === 'Escape') return 'Your computer uses those keys for something else.';
  if (isWebsite && keptByBrowsers.has(keys)) return 'Your browser keeps those keys for itself.';
  const isFunctionKey = /^F\d+$/.test(key);
  if (!parts.includes('CmdOrCtrl') && !isFunctionKey) {
    return `Add ${isMac ? 'Command' : 'Ctrl'}, or use a function key, so it doesn’t get in the way of typing.`;
  }
  return null;
}
