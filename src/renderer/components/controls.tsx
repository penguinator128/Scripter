import type { MouseEvent, ReactNode } from 'react';
import { type Command, commandList, isKnownCommand } from '../../shared/commands';
import type { App } from '../app';
import { useStore } from '../store';
import { iconFor } from '../tools';
import { Icon, type IconName } from './Icon';

const macKeys: Record<string, string> = { CmdOrCtrl: '⌘', Alt: '⌥', Shift: '⇧', Up: '↑', Down: '↓', Enter: '↩' };
const macOrder = ['Alt', 'Shift', 'CmdOrCtrl'];

/** A shortcut the way each system writes it: ⌥⌘1 on a Mac, Ctrl+Alt+1 elsewhere. */
export function keysText(keys: string, isMac: boolean): string {
  const parts = keys.split('+');
  if (!isMac) return parts.map((part) => (part === 'CmdOrCtrl' ? 'Ctrl' : part)).join('+');
  const key = parts.pop()!;
  const held = macOrder.filter((part) => parts.includes(part)).map((part) => macKeys[part]);
  return held.join('') + (macKeys[key] ?? key);
}

export const shortcutText = ({ shortcuts, info }: App, command: Command) =>
  keysText(shortcuts.value[command] ?? '', info.isMac);

/** What the label says when you point at something. Tooltips.tsx draws it. */
export const tip = (name: string, hint?: string, keys?: string) => ({
  'data-tip': name,
  'data-tip-hint': hint,
  'data-tip-keys': keys || undefined,
});

export function commandTip(app: App, command: Command, name?: string, hint?: string) {
  const info = isKnownCommand(command) ? commandList[command] : null;
  return tip(name ?? info?.name ?? '', hint ?? info?.hint, shortcutText(app, command));
}

/** Keeps the cursor in the script while you click a button. */
export const keepFocus = (event: MouseEvent) => event.preventDefault();

/** A button that runs a command. Its name, what it does and its shortcut show when you point at it. */
export function CommandButton(props: {
  app: App;
  command: Command;
  name?: string;
  hint?: string;
  icon?: IconName;
  isDisabled?: boolean;
  /** Text to show, next to the icon if there is one. */
  children?: ReactNode;
}) {
  const { app, command, hint, isDisabled, children } = props;
  const ticked = useStore(app.ticked);
  const name = props.name ?? (isKnownCommand(command) ? commandList[command].name : '');
  const isOn = ticked.has(command);
  const icon = props.icon ?? iconFor(command, isOn);
  return (
    <button
      className={children ? 'tool with-text' : 'tool'}
      aria-label={children ? undefined : name}
      aria-pressed={canBeTicked(command) ? isOn : undefined}
      disabled={isDisabled}
      {...commandTip(app, command, name, hint)}
      onMouseDown={keepFocus}
      onClick={() => app.run(command, 'button')}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

const switches = new Set<Command>([
  'bold', 'italic', 'underline', 'paper-a4', 'paper-letter', 'scene-numbers', 'print-notes', 'lock-pages',
  'spellcheck', 'light-theme', 'focus', 'page-view', 'typewriter', 'dark-page',
]);

/** Whether a command turns something on and off, so its button can stay lit. */
export const canBeTicked = (command: Command) =>
  switches.has(command) || command.startsWith('element-') || command.startsWith('panel-');
