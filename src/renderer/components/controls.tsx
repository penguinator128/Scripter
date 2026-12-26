import { type KeyboardEvent, type MouseEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type Command, commandList, isKnownCommand } from '../../shared/commands';
import type { App } from '../app';
import { device } from '../device';
import { openMenuOn } from '../long-press';
import { useStore } from '../store';
import { iconFor } from '../tools';
import { Icon, type IconName } from './Icon';
import { under } from './PopupMenu';

const macKeys: Record<string, string> = { CmdOrCtrl: '⌘', Alt: '⌥', Shift: '⇧', Up: '↑', Down: '↓', Left: '←', Right: '→', Enter: '↩' };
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

/** How far an arrow key moves the bar between two things. With Shift, it's only a little. */
export function barStep({ key, shiftKey }: KeyboardEvent, isRow: boolean): number {
  const [less, more] = isRow ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
  const step = shiftKey ? 1 : 20;
  return key === more ? step : key === less ? -step : 0;
}

/** Keeps the cursor in the script while you click a button. */
export const keepFocus = (event: MouseEvent) => event.preventDefault();

/**
 * What to do when the pointer's let go at the end of a drag. A quick drag can end before its last bit
 * of movement has been drawn, so that's drawn first, and nothing lands short of where you left it.
 */
export function useLetGo<E>(move: (event: E) => void, release: (event: E) => void): (event: E) => void {
  const latest = useRef(release);
  useLayoutEffect(() => {
    latest.current = release;
  });
  return (event) => {
    flushSync(() => move(event));
    latest.current(event);
  };
}

/**
 * In Safari, the first Enter in a box with a list of choices only puts the list away. With this on
 * the form, one Enter is enough, unless you're moving through the list with the arrow keys. It's
 * the same in a drop-down, which Space opens.
 */
export function useOneEnter() {
  const isChoosing = useRef(false);
  return (event: KeyboardEvent<HTMLFormElement>) => {
    const { key, target, currentTarget, nativeEvent } = event;
    const hasList = target instanceof HTMLInputElement && target.list !== null && !isChoosing.current;
    if (key === 'Enter' && (hasList || target instanceof HTMLSelectElement) && !nativeEvent.isComposing) {
      event.preventDefault();
      currentTarget.requestSubmit();
    }
    isChoosing.current = key === 'ArrowDown' || key === 'ArrowUp';
  };
}

/**
 * For a window with choices on one side and a preview on the other. On a phone there's only room for
 * one of them, and the button goes between the two. Everywhere else you don't see it.
 */
export function usePreviewSwitch() {
  const [isPreview, setIsPreview] = useState(false);
  return {
    isPreview,
    look: isPreview ? 'with-preview showing-preview' : 'with-preview',
    button: (
      <button type="button" className="preview-switch" onClick={() => setIsPreview(!isPreview)}>
        {isPreview ? 'Choices' : 'Preview'}
      </button>
    ),
  };
}

/** On a touch screen, opens what a right-click would on whatever it's in. With a mouse there's no need for it. */
export function MoreButton({ label }: { label: string }) {
  const { isTouch } = useStore(device);
  if (!isTouch) return null;
  return (
    <button
      className="tiny touch-more"
      aria-label={`More for ${label}`}
      aria-haspopup="menu"
      onClick={(event) => {
        event.stopPropagation();
        const { x, y } = under(event);
        openMenuOn(event.currentTarget, x, y);
      }}
    >
      <Icon name="more" />
    </button>
  );
}

/** What's under this line stays folded away until you open it. */
export function Foldaway(props: { name: ReactNode; className?: string; isOpen?: boolean; children: ReactNode }) {
  const { name, className, isOpen, children } = props;
  return (
    <details className={className} open={isOpen || undefined}>
      <summary>
        <Icon name="collapse" />
        {name}
      </summary>
      {children}
    </details>
  );
}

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
  'spellcheck', 'light-theme', 'focus', 'fill-window', 'show-tags', 'show-shots', 'show-structure', 'show-notes', 'page-view', 'typewriter', 'dark-page', 'scroll-together',
]);

/** Whether a command turns something on and off, so its button can stay lit. */
export const canBeTicked = (command: Command) =>
  switches.has(command) || command.startsWith('element-') || command.startsWith('panel-');
