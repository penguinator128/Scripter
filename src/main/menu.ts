import type { MenuItemConstructorOptions } from 'electron';
import { type Command, type MenuState, shortcuts } from '../shared/commands';
import { panelNames, panels } from '../shared/panels';
import { elementChoices, extensions } from '../shared/script/elements';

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

/** The menu bar. Only add an item here once it does something. */
export function menuTemplate(options: MenuOptions): Item[] {
  const { appName, isMac, state, run, checkForUpdates, showLicences } = options;

  const always = (label: string, command: Command): Item => ({
    label,
    accelerator: shortcuts[command],
    click: () => run(command),
  });
  /** Only available while you're working on a script. */
  const item = (label: string, command: Command): Item => ({
    ...always(label, command),
    enabled: state.canEdit,
  });
  const tick = (label: string, command: Command): Item => ({
    ...item(label, command),
    type: 'checkbox',
    checked: state.ticked.includes(command),
  });
  const choice = (label: string, command: Command): Item => ({
    ...tick(label, command),
    type: 'radio',
  });

  const about: Item = { role: 'about', label: `About ${appName}` };

  const file: Item = {
    label: 'File',
    submenu: [
      always('New Script', 'new'),
      always('Open…', 'open'),
      always('Import Final Draft or Fountain…', 'import'),
      {
        label: 'Open Recent',
        enabled: state.recent.length > 0,
        submenu: state.recent.map((name, index) => always(name, `open-recent-${index}`)),
      },
      separator,
      item('Save', 'save'),
      item('Save As…', 'save-as'),
      item('Restore Backup…', 'restore-backup'),
      separator,
      item('Title Page…', 'title-page'),
      {
        label: 'Page Size',
        enabled: state.canEdit,
        submenu: [choice('A4', 'paper-a4'), choice('US Letter', 'paper-letter')],
      },
      separator,
      item('Export PDF…', 'export-pdf'),
      item('Export Final Draft…', 'export-fdx'),
      item('Export Fountain…', 'export-fountain'),
      separator,
      isMac ? { role: 'close' } : { role: 'quit', label: 'Exit' },
    ],
  };

  const edit: Item = {
    label: 'Edit',
    submenu: [
      always('Undo', 'undo'),
      always('Redo', 'redo'),
      separator,
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'pasteAndMatchStyle', label: 'Paste Without Formatting' },
      { role: 'selectAll' },
      separator,
      item('Find and Replace…', 'find'),
      item('Find Next', 'find-next'),
      item('Find Previous', 'find-previous'),
      separator,
      tick('Check Spelling', 'spellcheck'),
    ],
  };

  const format: Item = {
    label: 'Format',
    submenu: [
      item('Choose Element…', 'choose-element'),
      ...elementChoices.map(({ choice, name }) => item(name, `element-${choice}`)),
      separator,
      item('Bold', 'bold'),
      item('Italic', 'italic'),
      item('Underline', 'underline'),
      separator,
      item('Dual Dialogue', 'dual'),
      {
        label: 'After a Name',
        enabled: state.canEdit,
        submenu: extensions.map((extension) => item(extension, `extension-${extension}`)),
      },
      separator,
      item('Cleanup…', 'cleanup'),
      item('Restore Original Text', 'restore-original'),
    ],
  };

  const scene: Item = {
    label: 'Scene',
    submenu: [
      item('Add Scene', 'add-scene'),
      item('Duplicate Scene', 'duplicate-scene'),
      item('Omit or Restore Scene', 'omit-scene'),
      item('Delete Scene', 'delete-scene'),
      separator,
      item('Move Scene Up', 'move-scene-up'),
      item('Move Scene Down', 'move-scene-down'),
      separator,
      tick('Show Scene Numbers', 'scene-numbers'),
      tick('Print Notes', 'print-notes'),
      tick('Lock Pages', 'lock-pages'),
    ],
  };

  const view: Item = {
    label: 'View',
    submenu: [
      {
        label: 'Panels',
        enabled: state.canEdit,
        submenu: panelNames
          .filter((name) => name !== 'script')
          .map((name) => tick(panels[name].title, `panel-${name}`)),
      },
      {
        label: 'Workspace',
        enabled: state.canEdit,
        submenu: [
          ...state.workspaces.map((name, index) => choice(name, `workspace-${index}`)),
          separator,
          item('Save Workspace…', 'save-workspace'),
          item('Reset Workspace', 'reset-workspace'),
        ],
      },
      separator,
      tick('Focus', 'focus'),
      item('Next Panel', 'next-panel'),
      item('Previous Panel', 'previous-panel'),
      separator,
      tick('Page View', 'page-view'),
      tick('Typewriter Mode', 'typewriter'),
      tick('Dark Page', 'dark-page'),
      tick('Light Window', 'light-theme'),
      separator,
      item('Zoom In', 'zoom-in'),
      item('Zoom Out', 'zoom-out'),
      item('Actual Size', 'zoom-reset'),
      separator,
      { role: 'togglefullscreen', label: 'Full Screen' },
    ],
  };

  const help: Item = {
    role: 'help',
    label: 'Help',
    submenu: [
      {
        label: 'Check for Updates',
        toolTip: 'Opens the Releases page in your browser',
        click: checkForUpdates,
      },
      {
        label: 'Open-Source Licences',
        toolTip: 'Shows the licences of the free software this app is built with',
        click: showLicences,
      },
      ...(isMac ? [] : [separator, about]),
    ],
  };

  if (!isMac) return [file, edit, format, scene, view, help];

  const app: Item = {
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
  return [app, file, edit, format, scene, view, window, help];
}
