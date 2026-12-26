import type { ScriptFormat } from './convert';
import { type PanelName, panelNames, panels } from './panels';
import { type ElementChoice, elementChoices, type Extension, extensions } from './script/elements';
import { isWebsite } from './platform';
import type { Paper } from './script/schema';
import { type Shortcuts, shortcutsWith } from './shortcuts';

export const commandGroups = ['Film', 'Text', 'Line Types', 'Scenes', 'Shots', 'Elements', 'Page', 'Review', 'Panels', 'View'] as const;
export type CommandGroup = (typeof commandGroups)[number];

export interface CommandInfo {
  name: string;
  /** What it does, when the name doesn't say it all. */
  hint?: string;
  group: CommandGroup;
  shortcut?: string;
}

/** Everything the menus, icons and shortcuts can do, apart from the lists further down. */
const simple = {
  new: { group: 'Film', name: 'New Film', hint: 'Start a new film. It’s saved in your projects folder straight away.', shortcut: 'CmdOrCtrl+N' },
  'new-script': { group: 'Film', name: 'New Script', hint: 'Add another script to this film, such as a shorter version' },
  open: { group: 'Film', name: 'Open', hint: 'Open a film from your computer', shortcut: 'CmdOrCtrl+O' },
  import: { group: 'Film', name: 'Import', hint: 'Bring in a PDF, a Word document, plain text, or a script from Final Draft or a Fountain app' },
  home: { group: 'Film', name: 'Back', hint: 'From a script to its film’s page, then to all your films. Everything’s saved first.', shortcut: 'CmdOrCtrl+[' },
  'side-by-side': { group: 'Film', name: 'Side by Side', hint: 'Read another script, an older draft or a reference next to yours' },
  compare: { group: 'Film', name: 'Compare Changes', hint: 'See what’s new, gone or moved between two drafts, down to the word' },
  save: { group: 'Film', name: 'Save Now', hint: 'Scripter saves by itself as you write. This saves this second.', shortcut: 'CmdOrCtrl+S' },
  'save-as': { group: 'Film', name: 'Save As', hint: 'Choose another place or name for this project', shortcut: 'CmdOrCtrl+Shift+S' },
  'restore-backup': { group: 'Film', name: 'Restore Backup', hint: 'Bring back an earlier version' },
  'title-page': { group: 'Film', name: 'Title Page', hint: 'Title, credits and contact details' },
  'export-pdf': { group: 'Film', name: 'Export', hint: 'The script, shot list, storyboard and everything else, as PDFs', shortcut: 'CmdOrCtrl+E' },
  'export-fdx': { group: 'Film', name: 'Export Final Draft', hint: 'Save a copy that Final Draft can open' },
  'export-fountain': { group: 'Film', name: 'Export Fountain', hint: 'Save a copy as Fountain, a plain text format' },
  settings: { group: 'Film', name: 'Settings', hint: 'Change how Scripter looks and works', shortcut: 'CmdOrCtrl+,' },

  undo: { group: 'Text', name: 'Undo', hint: 'Take back the last thing you did', shortcut: 'CmdOrCtrl+Z' },
  redo: { group: 'Text', name: 'Redo', hint: 'Do it again after Undo', shortcut: 'CmdOrCtrl+Shift+Z' },
  bold: { group: 'Text', name: 'Bold', hint: 'Make the words you’ve selected bold', shortcut: 'CmdOrCtrl+B' },
  italic: { group: 'Text', name: 'Italic', hint: 'Make the words you’ve selected italic', shortcut: 'CmdOrCtrl+I' },
  underline: { group: 'Text', name: 'Underline', hint: 'Underline the words you’ve selected', shortcut: 'CmdOrCtrl+U' },
  highlight: { group: 'Text', name: 'Highlight', hint: 'Colour in the words you’ve selected, or the word you’re in', shortcut: 'CmdOrCtrl+Shift+H' },
  'line-menu': { group: 'Text', name: 'More for This Line', hint: 'Everything you can do with the words or line you’re on, such as fixing its spelling. A right-click opens it too.' },
  find: { group: 'Text', name: 'Find and Replace', hint: 'Look for words in the script, and swap them', shortcut: 'CmdOrCtrl+F' },
  'find-next': { group: 'Text', name: 'Find Next', hint: 'Go to the next match', shortcut: 'CmdOrCtrl+G' },
  'find-previous': { group: 'Text', name: 'Find Previous', hint: 'Go to the match before', shortcut: 'CmdOrCtrl+Shift+G' },

  'choose-element': { group: 'Line Types', name: 'Choose Line Type', hint: 'Say what kind of line this is', shortcut: 'CmdOrCtrl+K' },
  direction: { group: 'Line Types', name: 'Switch (Pause) Position', hint: 'Move words in brackets, such as (pause), into the speech or out to the far left' },
  tone: { group: 'Line Types', name: 'Tone', hint: 'Say how some words are said, in tiny grey brackets above or below them', shortcut: 'CmdOrCtrl+Alt+T' },
  dual: { group: 'Line Types', name: 'Dual Dialogue', hint: 'Put two speeches side by side, or split them again', shortcut: 'CmdOrCtrl+D' },

  'add-scene': { group: 'Scenes', name: 'Add Scene', hint: 'Add a scene after this one', shortcut: 'CmdOrCtrl+Shift+N' },
  'duplicate-scene': { group: 'Scenes', name: 'Duplicate Scene', hint: 'Copy this scene, just after it' },
  'omit-scene': { group: 'Scenes', name: 'Omit or Restore Scene', hint: 'Take a scene out but keep its number, or bring it back' },
  'delete-scene': { group: 'Scenes', name: 'Delete Scene', hint: 'Take this scene out. Undo brings it back.' },
  'move-scene-up': { group: 'Scenes', name: 'Move Scene Up', hint: 'Put this scene before the one above', shortcut: 'CmdOrCtrl+Alt+Up' },
  'move-scene-down': { group: 'Scenes', name: 'Move Scene Down', hint: 'Put this scene after the one below', shortcut: 'CmdOrCtrl+Alt+Down' },
  'scene-numbers': { group: 'Scenes', name: 'Scene Numbers', hint: 'Show scene numbers on both sides' },

  'add-shot': { group: 'Shots', name: 'Add Shot', hint: 'Put a shot beside the line you’re on, or the lines you’ve selected', shortcut: 'CmdOrCtrl+Alt+S' },
  'link-shot': { group: 'Shots', name: 'Link to Shot', hint: 'Show that the words you’re on happen at the same time as a shot', shortcut: 'CmdOrCtrl+Alt+K' },
  'show-shots': { group: 'Shots', name: 'Shot Markers', hint: 'Show which lines each shot covers, beside the script. Only on screen.' },

  'tag-element': { group: 'Elements', name: 'Tag Element', hint: 'Put the words you’ve selected on the list of things your film needs', shortcut: 'CmdOrCtrl+Shift+E' },
  'auto-tag': { group: 'Elements', name: 'Auto Tag', hint: 'Find the props, costumes, weather and so on in your script, and tag them all at once' },
  'scene-characters': { group: 'Scenes', name: 'Characters in This Scene', hint: 'Who’s in the scene you’re on. Choose one to open their page.' },
  'show-tags': { group: 'Elements', name: 'Tag Colours', hint: 'Colour the words you’ve tagged. Only on screen.' },
  'export-elements': { group: 'Elements', name: 'Export Elements', hint: 'An element list, a packing checklist or breakdown sheets, as a PDF or a spreadsheet' },

  'paper-a4': { group: 'Page', name: 'A4', hint: 'The usual paper in Australia and most of the world' },
  'paper-letter': { group: 'Page', name: 'US Letter', hint: 'The usual paper in the United States' },
  'lock-pages': { group: 'Page', name: 'Lock Pages', hint: 'Keep the page numbers, so extra pages become 2A, 2B' },
  'print-notes': { group: 'Page', name: 'Print Notes', hint: 'Include your notes when you export' },

  spellcheck: { group: 'Review', name: 'Check Spelling', hint: 'Underline words that might be misspelt. It works offline.' },
  cleanup: { group: 'Review', name: 'Cleanup', hint: 'Sort rough notes into dialogue, shots and so on', shortcut: 'CmdOrCtrl+Shift+L' },
  'restore-original': { group: 'Review', name: 'Restore Original Text', hint: 'Put a line back to how it was before Cleanup' },
  'add-note': { group: 'Review', name: 'Add Sticky Note', hint: 'Put a note beside the line you’re on. Or drag one out yourself, in the space beside the page.', shortcut: 'CmdOrCtrl+Alt+M' },
  'show-notes': { group: 'Review', name: 'Notes and Highlights', hint: 'Show your sticky notes and highlights, or hide them all. Only on screen.' },
  'next-change': { group: 'Review', name: 'Next Change', hint: 'Go to the next thing that’s different in Compare Changes', shortcut: 'F7' },
  'previous-change': { group: 'Review', name: 'Previous Change', hint: 'Go to the change before in Compare Changes', shortcut: 'Shift+F7' },

  'save-workspace': { group: 'Panels', name: 'Save Workspace', hint: 'Keep the way your panels are laid out now' },
  'reset-workspace': { group: 'Panels', name: 'Reset Workspace', hint: 'Put the panels back to how this workspace started' },
  'fill-window': { group: 'Panels', name: 'Fill the Window', hint: 'Give the panel you’re in all the room, or put it back' },
  'swap-sides': { group: 'Panels', name: 'Swap Sides', hint: 'Put your script on the other side of what you’re reading beside it' },
  'scroll-together': { group: 'Panels', name: 'Scroll Together', hint: 'Scroll what’s side by side at the same time. Turn it off to line them up first.' },
  'next-panel': { group: 'Panels', name: 'Next Panel', hint: 'Move the keyboard to the next panel', shortcut: 'F6' },
  'previous-panel': { group: 'Panels', name: 'Previous Panel', hint: 'Move the keyboard to the panel before', shortcut: 'Shift+F6' },

  focus: { group: 'View', name: 'Focus', hint: 'Only the script', shortcut: 'CmdOrCtrl+Shift+F' },
  'dark-page': { group: 'View', name: 'Dark Page', hint: 'Light words on a dark page. Exports stay black on white.' },
  'page-view': { group: 'View', name: 'Pages', hint: 'See the script as pages, or as one long page' },
  'show-structure': { group: 'View', name: 'Structure Lines', hint: 'Show your acts, beats and storylines down the side of the script. Only on screen.' },
  typewriter: { group: 'View', name: 'Typewriter', hint: 'Keep the line you’re on in the middle' },
  'light-theme': { group: 'View', name: 'Light Window', hint: 'Make the window light or dark' },
  'zoom-in': { group: 'View', name: 'Bigger Text', hint: 'Only on screen. Exports stay at 12 pt.', shortcut: 'CmdOrCtrl+=' },
  'zoom-out': { group: 'View', name: 'Smaller Text', hint: 'Only on screen. Exports stay at 12 pt.', shortcut: 'CmdOrCtrl+-' },
  'zoom-reset': { group: 'View', name: 'Normal Text Size', hint: 'Back to 100%', shortcut: 'CmdOrCtrl+0' },
  'zoom-fit': { group: 'View', name: 'Fit Page Width', hint: 'Make the page as wide as the space it’s in' },
  'all-tools': { group: 'View', name: 'All Tools', hint: 'Every tool in one place. Choose which ones are in your top bar.', shortcut: 'CmdOrCtrl+Shift+K' },
} as const satisfies Record<string, CommandInfo>;

/** The website does some of these another way, and browsers keep a few shortcuts for themselves. */
const onTheWebsite: Partial<Record<SimpleCommand, Partial<CommandInfo>>> = {
  new: { hint: 'Start a new film. It’s saved in this browser straight away.', shortcut: 'CmdOrCtrl+Alt+N' },
  open: { hint: 'Open a .scripter file from this device' },
  'save-as': { name: 'Download a Copy', hint: 'Keep a .scripter file, to back this film up or move it somewhere else' },
  'add-scene': { shortcut: 'CmdOrCtrl+Shift+Enter' },
};

type SimpleCommand = keyof typeof simple;
type KnownCommand =
  | SimpleCommand
  | `element-${ElementChoice}`
  | `extension-${Extension}`
  | `panel-${PanelName}`
  | `paper-${Paper}`
  | `export-${ScriptFormat}`;

/** Everything the menus can ask the window to do. The ones that aren't "known" can't have a shortcut or a button. */
export type Command = KnownCommand | 'check-for-updates' | `open-recent-${number}` | `workspace-${number}`;

const elementHints: Partial<Record<ElementChoice, string>> = {
  scene: 'Where and when, such as INT. KITCHEN - DAY',
  action: 'What we see and hear',
  character: 'Who’s speaking',
  parenthetical: 'A short direction inside a speech',
  dialogue: 'What they say',
  transition: 'How we move on, such as CUT TO:',
  shot: 'What the camera sees',
  voiceover: 'A character we hear but don’t see speaking',
  audio: 'A sound or a piece of music',
  text: 'Words that appear on the screen',
  quote: 'A quotation in a thin box',
  note: 'A note to yourself',
  general: 'Anything else, with no special layout',
  fade: 'FADE IN: at the start',
  subheader: 'A smaller heading inside a scene',
  intercut: 'Cutting between two places at once',
};

export const commandList = {
  ...simple,
  ...(isWebsite &&
    Object.fromEntries(
      Object.entries(onTheWebsite).map(([command, changes]) => [command, { ...simple[command as SimpleCommand], ...changes }]),
    )),
  ...Object.fromEntries(
    elementChoices.map(({ choice, name, shortcut }) => [
      `element-${choice}`,
      { group: 'Line Types', name, hint: elementHints[choice], shortcut },
    ]),
  ),
  ...Object.fromEntries(
    extensions.map((extension) => [
      `extension-${extension}`,
      { group: 'Line Types', name: extension, hint: `Add or remove ${extension} after a character’s name` },
    ]),
  ),
  ...Object.fromEntries(
    panelNames
      .filter((name) => name !== 'script')
      .map((name) => [`panel-${name}`, { group: 'Panels', name: panels[name].title, hint: panels[name].hint }]),
  ),
} as Record<KnownCommand, CommandInfo>;

export const isKnownCommand = (name: string): name is KnownCommand => name in commandList;

/** What the menus need to know to tick and grey out the right items. */
export interface MenuState {
  /** The first screen, a film's own page, or one of its scripts. */
  place: 'home' | 'film' | 'script';
  /** Whether a script is in front of you. False while a dialog is open, so nothing behind it can change. */
  canEdit: boolean;
  /** The same for things that work on a film's own page too. */
  canChangeFilm: boolean;
  ticked: Command[];
  workspaces: string[];
  recent: string[];
  shortcuts: Shortcuts;
}

export const startingMenu: MenuState = {
  place: 'home',
  canEdit: false,
  canChangeFilm: false,
  ticked: [],
  workspaces: [],
  recent: [],
  shortcuts: shortcutsWith({}),
};
