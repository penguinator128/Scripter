import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { type Command, commandGroups, commandList } from '../../../shared/commands';
import { clashWith, keysFrom, reasonNot, usualShortcut } from '../../../shared/shortcuts';
import type { App } from '../../app';
import { useStore } from '../../store';
import { keysText, tip } from '../controls';
import { Icon } from '../Icon';
import { type Details, type Row, type Section, startingWith } from './rows';

export function shortcutsSection({ app }: Details): Section {
  const commands = Object.entries(commandList) as [Command & keyof typeof commandList, (typeof commandList)[keyof typeof commandList]][];
  return {
    id: 'shortcuts',
    name: 'Shortcuts',
    icon: 'keyboard',
    usual: startingWith('shortcuts'),
    groups: [
      ...commandGroups.map((group) => ({
        name: group,
        rows: commands
          .filter(([, info]) => info.group === group)
          .map(([command, { name }]) => ({
            name,
            words: `keyboard shortcut keys ${keysText(app.shortcuts.value[command] ?? '', app.info.isMac)}`,
            control: <ShortcutField app={app} command={command} />,
          })),
      })),
      { name: 'Without a Mouse', note: 'These always stay the same.', rows: withoutMouse(app.info.isMac) },
    ],
  };
}

/** What the arrow keys and a few others do, for everything that's usually dragged or right-clicked. */
const withoutMouse = (isMac: boolean): Row[] =>
  (
    [
      ['Open the menu for what you’re on', ['Shift+F10'], 'The same one as a right-click. The Menu key opens it too.'],
      ['Move the line between two panels', ['Left', 'Right'], 'Go to the line with Tab first. Shift makes the steps smaller.'],
      ['Pick another card on a board', ['Alt+Left', 'Alt+Right'], 'Shift as well keeps the ones you’ve already picked.'],
      ['Move what’s picked on a board', ['Left', 'Right'], 'Shift makes the steps smaller.'],
      ['Put something on a board', ['Enter'], 'Press its letter first, such as I for an idea.'],
      ['Move a beat in the list', ['Up', 'Down'], 'While you’re on its handle.'],
      ['Move a block in the outline, or an icon in the top bar', ['Alt+Left', 'Alt+Right'], undefined],
    ] satisfies [string, string[], string | undefined][]
  ).map(([name, all, hint]) => ({
    name,
    hint,
    words: 'keyboard keys accessibility',
    control: (
      <span className="shortcut">
        {all.map((keys) => (
          <kbd key={keys}>{keysText(keys, isMac)}</kbd>
        ))}
      </span>
    ),
  }));

const nameOf = (command: Command) => commandList[command as keyof typeof commandList].name;

/** The keys for one command. Click them, then press the new ones. */
function ShortcutField({ app, command }: { app: App; command: Command }) {
  const { isMac } = app.info;
  const all = useStore(app.shortcuts);
  const [isWaiting, setIsWaiting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [clash, setClash] = useState<{ keys: string; other: Command } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (clash) button.current?.parentElement?.querySelector<HTMLElement>('.clash button')?.focus();
  }, [clash]);

  const keys = all[command] ?? '';
  const usual = usualShortcut(command);

  /** Keeps only what's different from usual, so later versions can still improve the rest. */
  const save = (next: string, other?: Command) => {
    const changed = { ...app.preferences.value.shortcuts, [command]: next, ...(other && { [other]: '' }) };
    for (const [name, one] of Object.entries(changed)) if (one === usualShortcut(name as Command)) delete changed[name];
    app.changePreferences({ shortcuts: changed });
    setClash(null);
    setProblem(null);
  };
  const choose = (next: string) => {
    setIsWaiting(false);
    const other = next && clashWith(next, command, all);
    if (other) setClash({ keys: next, other });
    else save(next);
  };
  const press = (event: KeyboardEvent) => {
    if (!isWaiting) return;
    // Every key goes here while it's waiting, even ones that usually do something.
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') return setIsWaiting(false);
    const pressed = keysFrom(event.nativeEvent, isMac);
    if (!pressed) return;
    if (pressed === 'Backspace' || pressed === 'Delete') return choose('');
    const reason = reasonNot(pressed, isMac);
    if (reason) return setProblem(reason);
    choose(pressed);
  };

  return (
    <div className="shortcut">
      {keys !== usual && !isWaiting && !clash && (
        <button
          className="tiny"
          aria-label={`Usual keys for ${nameOf(command)}`}
          onClick={() => choose(usual)}
          {...tip('Use the usual keys', usual ? keysText(usual, isMac) : 'None')}
        >
          <Icon name="undo" />
        </button>
      )}
      <button
        ref={button}
        className="keys"
        aria-label={`Keys for ${nameOf(command)}: ${keys ? keysText(keys, isMac) : 'none'}`}
        aria-pressed={isWaiting}
        onClick={() => {
          setIsWaiting(!isWaiting);
          setProblem(null);
          setClash(null);
        }}
        onKeyDown={press}
        onBlur={() => setIsWaiting(false)}
      >
        {isWaiting ? 'Press the new keys' : keys ? <kbd>{keysText(keys, isMac)}</kbd> : 'None'}
      </button>
      {isWaiting && <p className="quiet">{problem ?? 'Backspace takes them off. Escape keeps them as they are.'}</p>}
      {clash && (
        <p className="clash" role="alert">
          {keysText(clash.keys, isMac)} is already used by {nameOf(clash.other)}.
          <button onClick={() => save(clash.keys, clash.other)}>Use It Here Instead</button>
          <button onClick={() => setClash(null)}>Leave It</button>
        </p>
      )}
    </div>
  );
}
