import type { MouseEvent, ReactNode } from 'react';
import { type Command, shortcuts } from '../../shared/commands';
import type { App } from '../app';
import { Icon, type IconName } from './Icon';

const macKeys: Record<string, string> = { CmdOrCtrl: '⌘', Alt: '⌥', Shift: '⇧', Up: '↑', Down: '↓' };
const macOrder = ['Alt', 'Shift', 'CmdOrCtrl'];

/** A shortcut the way each system writes it: ⌥⌘1 on a Mac, Ctrl+Alt+1 elsewhere. */
export function shortcutText(command: Command, isMac: boolean): string {
  const shortcut = shortcuts[command];
  if (!shortcut) return '';
  const parts = shortcut.split('+');
  if (!isMac) return parts.map((part) => (part === 'CmdOrCtrl' ? 'Ctrl' : part)).join('+');
  const key = parts.pop()!;
  const held = macOrder.filter((part) => parts.includes(part)).map((part) => macKeys[part]);
  return held.join('') + (macKeys[key] ?? key);
}

/** Keeps the cursor in the script while you click a button. */
export const keepFocus = (event: MouseEvent) => event.preventDefault();

/** A button that runs a command. It shows its shortcut when you point at it. */
export function CommandButton(props: {
  app: App;
  command: Command;
  name: string;
  /** What it does, when the name doesn't say it all. */
  hint?: string;
  icon?: IconName;
  isOn?: boolean;
  isDisabled?: boolean;
  /** Text to show, next to the icon if there is one. */
  children?: ReactNode;
}) {
  const { app, command, name, hint, icon, isOn, isDisabled, children } = props;
  const shortcut = shortcutText(command, app.info.isMac);
  return (
    <button
      className={children ? 'tool with-text' : 'tool'}
      aria-label={children ? undefined : name}
      aria-pressed={isOn}
      disabled={isDisabled}
      title={`${hint ?? name}${shortcut ? ` (${shortcut})` : ''}`}
      onMouseDown={keepFocus}
      onClick={() => app.run(command, 'button')}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
