import type { Command, MenuState } from './commands';
import { panelNames, panels } from './panels';
import { elementChoices, extensions } from './script/elements';

/** Things the app does itself, even with no window open. */
export type AppAction = 'check-for-updates' | 'licences' | 'in-a-browser' | 'about';
/** Things every app has, which the computer or the browser does. */
export type SystemAction = 'cut' | 'copy' | 'paste' | 'paste-plain' | 'select-all' | 'full-screen' | 'close' | 'quit';

/** One line in the menu bar. The desktop app hands these to the computer, and the website draws them. */
export interface MenuItem {
  label: string;
  keys?: string;
  command?: Command;
  app?: AppAction;
  system?: SystemAction;
  kind?: 'separator' | 'tick' | 'choice';
  isTicked?: boolean;
  isEnabled?: boolean;
  tip?: string;
  submenu?: MenuItem[];
}

const separator: MenuItem = { label: '', kind: 'separator' };

/** The menu bar, without the menus only a Mac has. Only add an item here once it does something. */
export function menuBar(state: MenuState, where: { appName: string; isMac: boolean; isWebsite?: boolean; isPhone?: boolean }): MenuItem[] {
  const { appName, isMac, isWebsite, isPhone } = where;
  const always = (label: string, command: Command): MenuItem => ({ label, command, keys: state.shortcuts[command] });
  /** Only available while you're working on a script. */
  const item = (label: string, command: Command): MenuItem => ({
    ...always(label, command),
    isEnabled: state.canEdit,
  });
  /** Available on a film's own page as well. */
  const filmItem = (label: string, command: Command): MenuItem => ({
    ...always(label, command),
    isEnabled: state.canChangeFilm,
  });
  const tick = (label: string, command: Command, kind: 'tick' | 'choice' = 'tick'): MenuItem => ({
    ...item(label, command),
    kind,
    isTicked: state.ticked.includes(command),
  });

  const file: MenuItem[] = [
    always('New Film', 'new'),
    filmItem('New Script in This Film', 'new-script'),
    always('Open…', 'open'),
    always('Import…', 'import'),
    {
      label: 'Open Recent',
      isEnabled: state.recent.length > 0,
      submenu: state.recent.map((name, index) => always(name, `open-recent-${index}`)),
    },
    separator,
    filmItem('Save Now', 'save'),
    filmItem(isWebsite ? 'Download a Copy…' : 'Save As…', 'save-as'),
    always('Restore Backup…', 'restore-backup'),
    filmItem('Side by Side…', 'side-by-side'),
    filmItem('Compare Changes', 'compare'),
    filmItem(state.place === 'script' ? 'Back to Film Page' : 'Back to Home', 'home'),
    separator,
    item('Title Page…', 'title-page'),
    {
      label: 'Page Size',
      isEnabled: state.canEdit,
      submenu: [tick('A4', 'paper-a4', 'choice'), tick('US Letter', 'paper-letter', 'choice')],
    },
    separator,
    item('Export…', 'export-pdf'),
    item('Export Final Draft…', 'export-fdx'),
    item('Export Fountain…', 'export-fountain'),
    item('Export Elements…', 'export-elements'),
  ];
  // On a Mac it's in the app's own menu, where every Mac app keeps it.
  if (isWebsite || !isMac) file.push(separator, always('Settings…', 'settings'));
  if (!isWebsite) file.push(separator, isMac ? { label: 'Close', system: 'close' } : { label: 'Exit', system: 'quit' });

  const edit: MenuItem[] = [
    always('Undo', 'undo'),
    always('Redo', 'redo'),
    separator,
    { label: 'Cut', system: 'cut' },
    { label: 'Copy', system: 'copy' },
    { label: 'Paste', system: 'paste' },
    { label: 'Paste Without Formatting', system: 'paste-plain' },
    { label: 'Select All', system: 'select-all' },
    item('More for This Line…', 'line-menu'),
    separator,
    item('Find and Replace…', 'find'),
    item('Find Next', 'find-next'),
    item('Find Previous', 'find-previous'),
    item('Next Change', 'next-change'),
    item('Previous Change', 'previous-change'),
    separator,
    tick('Check Spelling', 'spellcheck'),
  ];

  const format: MenuItem[] = [
    item('Choose Line Type…', 'choose-element'),
    ...elementChoices.map(({ choice, name }) => item(name, `element-${choice}`)),
    separator,
    item('Bold', 'bold'),
    item('Italic', 'italic'),
    item('Underline', 'underline'),
    item('Highlight…', 'highlight'),
    separator,
    item('Dual Dialogue', 'dual'),
    item('Switch (Pause) Position', 'direction'),
    item('Tone…', 'tone'),
    {
      label: 'After a Name',
      isEnabled: state.canEdit,
      submenu: extensions.map((extension) => item(extension, `extension-${extension}`)),
    },
    separator,
    item('Cleanup…', 'cleanup'),
    item('Restore Original Text', 'restore-original'),
  ];

  const scene: MenuItem[] = [
    item('Add Scene', 'add-scene'),
    item('Duplicate Scene', 'duplicate-scene'),
    item('Omit or Restore Scene', 'omit-scene'),
    item('Delete Scene', 'delete-scene'),
    separator,
    item('Move Scene Up', 'move-scene-up'),
    item('Move Scene Down', 'move-scene-down'),
    separator,
    item('Characters in This Scene…', 'scene-characters'),
    item('Add Sticky Note', 'add-note'),
    item('Add Shot Here', 'add-shot'),
    item('Link to Shot…', 'link-shot'),
    item('Tag Element…', 'tag-element'),
    item('Auto Tag…', 'auto-tag'),
    separator,
    tick('Show Scene Numbers', 'scene-numbers'),
    tick('Print Notes', 'print-notes'),
    tick('Lock Pages', 'lock-pages'),
  ];

  const view: MenuItem[] = [
    {
      label: 'Panels',
      isEnabled: state.canEdit,
      submenu: panelNames.filter((name) => name !== 'script').map((name) => tick(panels[name].title, `panel-${name}`)),
    },
    // A phone has one panel at a time, so there's nothing to lay out.
    ...(isPhone
      ? [tick('Focus', 'focus')]
      : [
          {
            label: 'Workspace',
            isEnabled: state.canEdit,
            submenu: [
              ...state.workspaces.map((name, index) => tick(name, `workspace-${index}`, 'choice')),
              separator,
              item('Save Workspace…', 'save-workspace'),
              item('Reset Workspace', 'reset-workspace'),
            ],
          },
          item('All Tools…', 'all-tools'),
          separator,
          tick('Focus', 'focus'),
          tick('Fill the Window With This Panel', 'fill-window'),
          item('Next Panel', 'next-panel'),
          item('Previous Panel', 'previous-panel'),
          item('Swap Sides', 'swap-sides'),
          tick('Scroll Together', 'scroll-together'),
        ]),
    separator,
    tick('Page View', 'page-view'),
    tick('Typewriter Mode', 'typewriter'),
    tick('Dark Page', 'dark-page'),
    tick('Shot Markers', 'show-shots'),
    ...(isPhone ? [] : [tick('Structure Lines', 'show-structure')]),
    tick('Tag Colours', 'show-tags'),
    tick('Notes and Highlights', 'show-notes'),
    tick('Light Window', 'light-theme'),
    separator,
    item('Bigger Text', 'zoom-in'),
    item('Smaller Text', 'zoom-out'),
    // On a phone they're the same size.
    ...(isPhone ? [] : [item('Normal Text Size', 'zoom-reset')]),
    item('Fit Page Width', 'zoom-fit'),
    ...(isPhone ? [] : [separator, { label: 'Full Screen', system: 'full-screen' } as const]),
  ];

  const help: MenuItem[] = [
    { label: 'Check for Updates', app: 'check-for-updates', tip: isWebsite ? undefined : 'Opens the Releases page in your browser' },
    { label: 'Open-Source Licences', app: 'licences', tip: 'Shows the licences of the free software this app is built with' },
  ];
  if (isWebsite) help.push({ label: 'What’s Different in a Browser', app: 'in-a-browser' });
  if (!isMac || isWebsite) help.push(separator, { label: `About ${appName}`, app: 'about' });

  return [
    { label: 'File', submenu: file },
    { label: 'Edit', submenu: edit },
    { label: 'Format', submenu: format },
    { label: 'Scene', submenu: scene },
    { label: 'View', submenu: view },
    { label: 'Help', submenu: help },
  ];
}
