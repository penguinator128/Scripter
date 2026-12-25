import type { MenuItemConstructorOptions } from 'electron';
import type { Command, MenuState } from '../shared/commands';
import { type AppAction, menuBar, type MenuItem, type SystemAction } from '../shared/menu';

interface MenuOptions {
  appName: string;
  isMac: boolean;
  state: MenuState;
  run: (command: Command) => void;
  checkForUpdates: () => void;
  showLicences: () => void;
}

type Item = MenuItemConstructorOptions;
const separator: Item = { type: 'separator' };

const roles: Record<SystemAction, Item['role']> = {
  cut: 'cut',
  copy: 'copy',
  paste: 'paste',
  'paste-plain': 'pasteAndMatchStyle',
  'select-all': 'selectAll',
  'full-screen': 'togglefullscreen',
  close: 'close',
  quit: 'quit',
};

/** Turns the menus into the ones the computer draws, and adds the ones only a Mac has. */
export function menuTemplate(options: MenuOptions): Item[] {
  const { appName, isMac, state, run, checkForUpdates, showLicences } = options;
  const about: Item = { role: 'about', label: `About ${appName}` };
  const actions: Record<Exclude<AppAction, 'about'>, () => void> = {
    'check-for-updates': checkForUpdates,
    licences: showLicences,
    // Only the website has this one.
    'in-a-browser': () => {},
  };

  const convert = (item: MenuItem): Item => {
    const { label, keys, command, app, system, kind, isTicked, isEnabled, tip, submenu } = item;
    if (kind === 'separator') return separator;
    if (app === 'about') return about;
    // The computer already has its own words for these, in its own language.
    if (system) return { role: roles[system], ...(['paste-plain', 'full-screen', 'quit'].includes(system) && { label }) };
    return {
      label,
      accelerator: keys,
      enabled: isEnabled,
      toolTip: tip,
      ...(submenu && { submenu: submenu.map(convert) }),
      ...(command && { click: () => run(command) }),
      ...(app && { click: actions[app] }),
      ...(kind && { type: kind === 'tick' ? ('checkbox' as const) : ('radio' as const), checked: isTicked }),
    };
  };

  const [file, edit, format, scene, view, help] = menuBar(state, { appName, isMac }).map(convert) as [Item, Item, Item, Item, Item, Item];
  if (!isMac) return [file, edit, format, scene, view, help];

  const app: Item = {
    label: appName,
    submenu: [
      about,
      separator,
      { label: 'Settings…', accelerator: state.shortcuts.settings, click: () => run('settings') },
      separator,
      { role: 'hide', label: `Hide ${appName}` },
      { role: 'hideOthers' },
      { role: 'unhide' },
      separator,
      { role: 'quit', label: `Quit ${appName}` },
    ],
  };
  const window: Item = {
    role: 'window',
    label: 'Window',
    submenu: [
      { role: 'minimize', label: 'Minimise' },
      { role: 'zoom' },
      separator,
      { role: 'front' },
    ],
  };
  return [app, file, edit, format, scene, view, window, { ...help, role: 'help' }];
}
