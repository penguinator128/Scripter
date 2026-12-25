import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { productName } from '../../../package.json';
import { type AppAction, menuBar, type MenuItem, type SystemAction } from '../../shared/menu';
import type { App } from '../app';
import { runEdit } from '../clipboard';
import { useStore } from '../store';
import { keepFocus, keysText } from './controls';
import { Icon } from './Icon';
import { type MenuChoice, PopupMenu } from './PopupMenu';

const canChoose = ({ kind, isEnabled = true }: MenuItem) => kind !== 'separator' && isEnabled;

/**
 * The menus across the top of the website. The desktop app uses the computer's own.
 *
 * Like those, opening one never moves the cursor out of what you're typing in, so Cut, Undo and Bold
 * always work on the right thing.
 */
export function MenuBar({ app }: { app: App }) {
  const state = useStore(app.menu);
  const { isMac } = app.info;
  const menus = menuBar(state, { appName: productName, isMac, isWebsite: true });
  /** Which menu is open, then which line is lit in it, and in each smaller list. Null means closed. */
  const [path, setPath] = useState<number[] | null>(null);
  const bar = useRef<HTMLElement>(null);
  const isOpen = path !== null;

  const choose = (item: MenuItem) => {
    setPath(null);
    runItem(app, item);
  };

  /** Returns false for keys that aren't the menu's business. */
  const press = (key: string): boolean => {
    const [menu, ...inside] = path!;
    const beside = (step: number) => setPath([(menu! + step + menus.length) % menus.length]);
    // The list the lit line is in. With nothing lit yet, it's the menu itself.
    let items = menus[menu!]!.submenu!;
    for (const index of inside.slice(0, -1)) items = items[index]!.submenu!;
    const lit = inside.at(-1);
    const light = (index: number) => setPath([menu!, ...inside.slice(0, -1), index]);
    const find = (step: number, wanted: (item: MenuItem) => boolean = () => true) => {
      const from = lit ?? (step > 0 ? -1 : 0);
      for (let away = 1; away <= items.length; away++) {
        const index = (from + step * away + items.length * 2) % items.length;
        if (canChoose(items[index]!) && wanted(items[index]!)) return light(index);
      }
    };
    const item = lit === undefined ? undefined : items[lit];
    const goIn = () => setPath([...path!, Math.max(0, item!.submenu!.findIndex(canChoose))]);
    switch (key) {
      case 'ArrowDown':
        find(1);
        return true;
      case 'ArrowUp':
        find(-1);
        return true;
      case 'ArrowRight':
        if (item?.submenu) goIn();
        else beside(1);
        return true;
      case 'ArrowLeft':
        if (inside.length > 1) setPath(path!.slice(0, -1));
        else beside(-1);
        return true;
      case 'Enter':
      case ' ':
        if (item?.submenu) goIn();
        else if (item) choose(item);
        return true;
      case 'Escape':
      case 'Tab':
      case 'F10':
        setPath(inside.length > 1 && key === 'Escape' ? path!.slice(0, -1) : null);
        return true;
      default:
        if (!/^\S$/.test(key)) return false;
        find(1, ({ label }) => label.toLowerCase().startsWith(key.toLowerCase()));
        return true;
    }
  };

  const latest = useRef(press);
  useEffect(() => void (latest.current = press));
  useEffect(() => {
    if (!isOpen) {
      // F10 opens the menus on Windows, so it does here too.
      const open = (event: KeyboardEvent) => {
        if (event.key !== 'F10' || event.shiftKey) return;
        event.preventDefault();
        setPath([0]);
      };
      window.addEventListener('keydown', open);
      return () => window.removeEventListener('keydown', open);
    }
    const type = (event: KeyboardEvent) => {
      const isShortcut = event.metaKey || event.ctrlKey || event.altKey;
      if (isShortcut) return setPath(null);
      if (!latest.current(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const closeOutside = (event: Event) => {
      if (!bar.current?.contains(event.target as Node)) setPath(null);
    };
    const leave = () => setPath(null);
    window.addEventListener('keydown', type, true);
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('blur', leave);
    return () => {
      window.removeEventListener('keydown', type, true);
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('blur', leave);
    };
  }, [isOpen]);

  return (
    <nav className="menu-bar" role="menubar" aria-label="Menus" ref={bar} onMouseDown={keepFocus}>
      {menus.map((menu, index) => (
        <span key={menu.label} className="menu-title">
          <button
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={path?.[0] === index}
            onClick={() => setPath(path?.[0] === index ? null : [index])}
            onPointerEnter={() => isOpen && path[0] !== index && setPath([index])}
          >
            {menu.label}
          </button>
          {path?.[0] === index && (
            <MenuList
              label={menu.label}
              items={menu.submenu!}
              isMac={isMac}
              lit={path.slice(1)}
              onLight={(inside) => setPath([index, ...inside])}
              onChoose={choose}
            />
          )}
        </span>
      ))}
    </nav>
  );
}

/** The same menus on a phone: one button, and a list you go into. */
export function PhoneMenu({ app }: { app: App }) {
  const state = useStore(app.menu);
  const [isOpen, setIsOpen] = useState(false);
  const menus = menuBar(state, { appName: productName, isMac: app.info.isMac, isWebsite: true, isPhone: true });
  const choicesFor = (items: MenuItem[]): MenuChoice[] =>
    items.flatMap((item, index) =>
      item.kind === 'separator'
        ? []
        : [
            {
              name: item.label,
              separate: items[index - 1]?.kind === 'separator',
              isTicked: item.kind ? item.isTicked : undefined,
              isOff: !canChoose(item),
              choices: item.submenu && choicesFor(item.submenu),
              run: () => runItem(app, item),
            },
          ],
    );
  return (
    <>
      <button className="tool" aria-label="Menu" aria-haspopup="menu" aria-expanded={isOpen} onMouseDown={keepFocus} onClick={() => setIsOpen(true)}>
        <Icon name="menu" />
      </button>
      {isOpen && <PopupMenu label="Menu" x={0} y={0} choices={choicesFor(menus)} onClose={() => setIsOpen(false)} />}
    </>
  );
}

interface ListProps {
  label: string;
  items: MenuItem[];
  isMac: boolean;
  /** The lit line in this list, then in the smaller list beside it. */
  lit: number[];
  isInside?: boolean;
  onLight: (path: number[]) => void;
  onChoose: (item: MenuItem) => void;
}

function MenuList({ label, items, isMac, lit: [lit, ...inside], isInside = false, onLight, onChoose }: ListProps) {
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = list.current!;
    const around = element.parentElement!.getBoundingClientRect();
    const { width, height } = element.getBoundingClientRect();
    const [left, top] = isInside ? [around.right - 3, around.top - 5] : [around.left, around.bottom];
    const goesLeft = isInside && left + width > innerWidth - 4;
    element.style.left = `${Math.max(4, goesLeft ? around.left - width + 3 : Math.min(left, innerWidth - width - 4))}px`;
    element.style.top = `${Math.max(4, Math.min(top, innerHeight - height - 4))}px`;
  }, [isInside]);

  return (
    <div className="menu-list" role="menu" aria-label={label} ref={list}>
      {items.map((item, index) => {
        if (item.kind === 'separator') return <hr key={index} />;
        const { submenu, kind, isTicked, keys } = item;
        const isLit = lit === index;
        return (
          <span key={index}>
            <button
              role={kind === 'tick' ? 'menuitemcheckbox' : kind === 'choice' ? 'menuitemradio' : 'menuitem'}
              className={isLit ? 'lit' : undefined}
              aria-checked={kind ? isTicked : undefined}
              aria-haspopup={submenu && 'menu'}
              aria-expanded={submenu && isLit}
              disabled={!canChoose(item)}
              onClick={() => (submenu ? onLight([index]) : onChoose(item))}
              onPointerMove={() => !isLit && onLight([index])}
            >
              <span>{item.label}</span>
              {(keys || submenu) && <kbd aria-hidden="true">{submenu ? '›' : keysText(keys!, isMac)}</kbd>}
            </button>
            {submenu && isLit && (
              <MenuList
                label={item.label}
                items={submenu}
                isMac={isMac}
                lit={inside}
                isInside
                onLight={(path) => onLight([index, ...path])}
                onChoose={onChoose}
              />
            )}
          </span>
        );
      })}
    </div>
  );
}

function runItem(app: App, { command, app: action, system }: MenuItem): void {
  if (command) app.run(command, 'menu');
  else if (action) runAppAction(app, action);
  else if (system) void runSystemAction(app, system);
}

function runAppAction(app: App, action: AppAction): void {
  if (action === 'about') app.about();
  if (action === 'licences') window.bridge.showLicences();
  if (action === 'in-a-browser') app.dialog.set({ kind: 'in-a-browser' });
  if (action === 'check-for-updates') void app.checkForUpdates();
}

async function runSystemAction(app: App, action: SystemAction): Promise<void> {
  switch (action) {
    case 'cut':
    case 'copy':
    case 'paste':
    case 'paste-plain':
      return runEdit(app, action);
    case 'select-all':
      document.execCommand('selectAll');
      return;
    case 'full-screen':
      return document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  }
}
