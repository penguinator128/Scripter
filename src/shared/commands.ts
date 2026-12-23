import type { ScriptFormat } from './convert';
import type { PanelName } from './panels';
import { type ElementChoice, elementChoices, type Extension } from './script/elements';
import type { Paper } from './script/schema';

/** Everything the menus can ask the window to do. */
export type Command =
  | 'new'
  | 'open'
  | `open-recent-${number}`
  | 'save'
  | 'save-as'
  | 'restore-backup'
  | 'title-page'
  | `paper-${Paper}`
  | 'export-pdf'
  | `export-${ScriptFormat}`
  | 'import'
  | 'undo'
  | 'redo'
  | 'find'
  | 'find-next'
  | 'find-previous'
  | 'spellcheck'
  | `element-${ElementChoice}`
  | 'choose-element'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'dual'
  | `extension-${Extension}`
  | 'lock-pages'
  | 'cleanup'
  | 'restore-original'
  | 'add-scene'
  | 'duplicate-scene'
  | 'omit-scene'
  | 'delete-scene'
  | 'move-scene-up'
  | 'move-scene-down'
  | 'scene-numbers'
  | 'print-notes'
  | `panel-${PanelName}`
  | `workspace-${number}`
  | 'save-workspace'
  | 'reset-workspace'
  | 'light-theme'
  | 'focus'
  | 'next-panel'
  | 'previous-panel'
  | 'page-view'
  | 'typewriter'
  | 'dark-page'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset';

const elementShortcuts = Object.fromEntries(
  elementChoices.map(({ choice, shortcut }) => [`element-${choice}`, shortcut]),
);

/** Written the way Electron's menus write them. CmdOrCtrl is Command on a Mac and Ctrl elsewhere. */
export const shortcuts: Partial<Record<Command, string>> = {
  new: 'CmdOrCtrl+N',
  open: 'CmdOrCtrl+O',
  save: 'CmdOrCtrl+S',
  'save-as': 'CmdOrCtrl+Shift+S',
  'export-pdf': 'CmdOrCtrl+E',
  undo: 'CmdOrCtrl+Z',
  redo: 'CmdOrCtrl+Shift+Z',
  find: 'CmdOrCtrl+F',
  'find-next': 'CmdOrCtrl+G',
  'find-previous': 'CmdOrCtrl+Shift+G',
  'choose-element': 'CmdOrCtrl+K',
  ...elementShortcuts,
  bold: 'CmdOrCtrl+B',
  italic: 'CmdOrCtrl+I',
  underline: 'CmdOrCtrl+U',
  dual: 'CmdOrCtrl+D',
  cleanup: 'CmdOrCtrl+Shift+L',
  'add-scene': 'CmdOrCtrl+Shift+N',
  'move-scene-up': 'CmdOrCtrl+Alt+Up',
  'move-scene-down': 'CmdOrCtrl+Alt+Down',
  'next-panel': 'F6',
  'previous-panel': 'Shift+F6',
  focus: 'CmdOrCtrl+Shift+F',
  'zoom-in': 'CmdOrCtrl+=',
  'zoom-out': 'CmdOrCtrl+-',
  'zoom-reset': 'CmdOrCtrl+0',
};

/** What the menus need to know to tick and grey out the right items. */
export interface MenuState {
  isProjectOpen: boolean;
  /** False while a dialog is open, so shortcuts can't change the script behind it. */
  canEdit: boolean;
  ticked: Command[];
  workspaces: string[];
  recent: string[];
}

export const startingMenu: MenuState = {
  isProjectOpen: false,
  canEdit: false,
  ticked: [],
  workspaces: [],
  recent: [],
};
