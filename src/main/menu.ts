import type { MenuItemConstructorOptions } from 'electron';

interface MenuOptions {
  appName: string;
  isMac: boolean;
  checkForUpdates: () => void;
}

const separator: MenuItemConstructorOptions = { type: 'separator' };

/** The menu bar. Only add an item here once it does something. */
export function menuTemplate({
  appName,
  isMac,
  checkForUpdates,
}: MenuOptions): MenuItemConstructorOptions[] {
  const about: MenuItemConstructorOptions = { role: 'about', label: `About ${appName}` };

  const edit: MenuItemConstructorOptions = {
    label: 'Edit',
    submenu: [{ role: 'copy' }, { role: 'selectAll' }],
  };

  const view: MenuItemConstructorOptions = {
    label: 'View',
    submenu: [
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      separator,
      { role: 'togglefullscreen' },
    ],
  };

  const updates: MenuItemConstructorOptions = {
    label: 'Check for Updates',
    toolTip: 'Opens the Releases page in your browser',
    click: checkForUpdates,
  };

  if (!isMac) {
    return [
      { label: 'File', submenu: [{ role: 'quit', label: 'Exit' }] },
      edit,
      view,
      { role: 'help', label: 'Help', submenu: [updates, separator, about] },
    ];
  }

  return [
    {
      label: appName,
      submenu: [
        about,
        separator,
        { role: 'hide', label: `Hide ${appName}` },
        { role: 'hideOthers' },
        { role: 'unhide' },
        separator,
        { role: 'quit', label: `Quit ${appName}` },
      ],
    },
    { label: 'File', submenu: [{ role: 'close' }] },
    edit,
    view,
    {
      role: 'window',
      label: 'Window',
      submenu: [
        { role: 'minimize', label: 'Minimise' },
        { role: 'zoom' },
        separator,
        { role: 'front' },
      ],
    },
    { role: 'help', label: 'Help', submenu: [updates] },
  ];
}
