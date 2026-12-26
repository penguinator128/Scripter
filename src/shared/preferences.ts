import { isColour, normalDarkness, normalLightness } from './appearance';
import { type Dock, readDock } from './dock';
import { type ItemCategory, startingCategories } from './film/items';
import { type FilmOrder, filmOrders } from './film/summary';
import type { Paper } from './script/schema';
import { readFrame, type ShotField, type ShotLayout, usualFrame } from './script/shot-list';
import { type StickyColour, stickyColours } from './script/stickies';
import type { SavedMark } from './script/watermark';
import { builtInWorkspaces, type Workspace } from './workspaces';
import { type ChartView, isChartView } from './writing/chart';
import { type Goal, isGoal } from './writing/goals';

/** What the bar at the bottom of the window can show. */
export const statusFacts = ['page', 'scene', 'words', 'scenes', 'time'] as const;
export type StatusFact = (typeof statusFacts)[number];

export interface LayoutBefore {
  dock: Dock;
  workspace: string;
  zoom: number;
}

/** Settings that belong to this computer, not to a project. */
export interface Preferences {
  /** Projects opened lately, newest first. */
  recent: string[];

  // The first screen
  filmView: 'cards' | 'list';
  filmOrder: FilmOrder;
  /** Films you've pinned or put away, by their own IDs. */
  pinnedFilms: string[];
  archivedFilms: string[];

  // How it looks
  /** "auto" follows the computer. */
  theme: 'dark' | 'light' | 'auto';
  /** A set of colours, from appearance.ts. */
  palette: string;
  /** 0 is a soft dark grey and 100 is completely black. */
  darkness: number;
  /** 0 is a soft light grey and 100 is completely white. */
  lightness: number;
  /** Blank means the ones that come with the palette. */
  accent: string;
  desk: string;
  strongContrast: boolean;
  /** How big the buttons and panels are, and the words in them. 1 is the usual size. */
  interfaceSize: number;
  textSize: number;
  tooltips: boolean;
  statusBar: StatusFact[];

  // Writing
  pageView: boolean;
  darkPage: boolean;
  typewriter: boolean;
  highlightLine: boolean;
  /** Whether words you've tagged are coloured in the script. */
  showTags: boolean;
  /** Clicking what somebody says offers to note how they say it. */
  offerTones: boolean;
  /** Tags props, costumes and so on by itself, once you've left a line. */
  autoTag: boolean;
  /** Whether each shot is marked beside the lines it covers. */
  showShots: boolean;
  /** Draws your acts, beats and storylines down the side of the page. */
  showStructure: boolean;
  /** Whether sticky notes and highlights are there at all, and the notes you've marked as done. */
  showNotes: boolean;
  showDoneNotes: boolean;
  /** The colours you used last, which the next ones start with. */
  noteColour: StickyColour;
  highlightColour: StickyColour;
  /** Whether two things side by side scroll at the same time. */
  scrollTogether: boolean;
  /** Whether Focus fades every line but the one you're on. */
  fadeInFocus: boolean;
  /** How big the script is on screen. */
  zoom: number;
  spellcheck: boolean;
  dictionary: 'au' | 'gb' | 'us';
  /** Words you've told the spellchecker are right. */
  words: string[];
  autocomplete: boolean;
  /** Whether Scripter works out what a line is by itself, offers to, or leaves it alone. */
  detection: 'automatic' | 'ask' | 'off';
  /** Whether pasting several lines offers to format them. */
  formatPastes: boolean;
  /** Whether typing gives you curly quotes and long dashes. */
  smartQuotes: boolean;
  /** Checks you've turned off, by the names in checks/kinds.ts. Spelling has its own setting. */
  checksOff: string[];

  // Goals and stats
  /** What you'd like to write each day or week. Empty means no goals. */
  goals: Goal[];
  /** Whether goals show while you're writing. */
  showGoals: boolean;
  /** Whether what you write each day is counted and kept, on this computer. */
  keepWriting: boolean;
  /** What you've taken out of the Stats panel, by the names in stat-choices.ts. */
  statsOff: string[];
  /** What the chart of your writing shows. */
  writingChart: ChartView;

  // What a new script starts with
  newPaper: Paper;
  newSceneNumbers: boolean;
  newBoldHeadings: boolean;
  newHeader: string;
  newFooter: string;
  /** The name of a watermark you've saved. Blank means none. */
  newWatermark: string;
  /** The kinds of element a new film starts with. */
  newCategories: ItemCategory[];
  /** The shape of the picture in a new film, such as 16:9. */
  newFrame: string;
  /** The name of the shot list layout a new film starts with. Blank means the usual columns. */
  newShotLayout: string;

  // Shot lists
  /** Columns you've arranged and kept, to use in any script. */
  shotLayouts: ShotLayout[];
  /** What you've added to each drop-down. */
  shotChoices: Partial<Record<ShotField, string[]>>;

  // Exporting
  /** Watermarks you've kept to use in any script. */
  watermarks: SavedMark[];

  // Files
  /** Where new films are kept. Blank means the usual place, a folder in Documents. */
  projectsFolder: string;
  /** Whether the film you were in opens by itself when the app starts. */
  openLast: boolean;
  /** Whether a script opens where you left off, instead of at the top. */
  openAtPlace: boolean;
  /** How often a film's own file is written while you're typing, in seconds. 0 is straight away. */
  autosave: number;
  /** How many minutes you write before the version you started with is kept as a backup. */
  backupEvery: number;
  /** How many of each film's newest backups to keep. */
  backupCount: number;
  backupLimitMB: number;
  /** Where exports go. Blank means beside the film. */
  exportFolder: string;
  /** The name an export starts with, such as "[title] - [date]". */
  exportName: string;
  /** Whether every film in your projects folder is kept in Google Drive too, once you've signed in. */
  keepInDrive: boolean;
  /** Whether the desktop app asks GitHub about new versions by itself, about once a day. */
  lookForUpdates: boolean;
  /** The new version you've said "Not Now" to on the first screen. */
  updateSeen: string;
  /** On the website, whether to suggest downloading a copy, and when it can next do that. */
  copyReminders: boolean;
  remindAfter: number;

  // The window
  /** The icons in your top bar, in order. */
  topBar: string[];
  /** Parts of the Inspector you've folded away, by name. */
  folded: string[];
  /** Where the panels are now. */
  dock: Dock;
  /** The workspace you last chose. */
  workspace: string;
  /** How everything was before you opened two things side by side, to go back to afterwards. */
  dockBefore: LayoutBefore | null;
  /** Workspaces you've saved. One with a built-in name replaces it. */
  workspaces: Workspace[];
  /** Only the shortcuts you've changed. A blank one is switched off. */
  shortcuts: Record<string, string>;
}

export const startingTopBar: string[] = [
  'undo', 'redo',
  'element-menu', 'element-scene', 'element-action', 'element-character', 'element-parenthetical', 'element-dialogue',
  'element-voiceover', 'element-transition', 'element-shot', 'element-quote', 'element-note',
  'bold', 'italic', 'underline', 'highlight', 'find',
  'cleanup', 'spellcheck', 'add-note',
  'scene-numbers',
  'panel-shots', 'panel-elements', 'panel-board', 'panel-outline',
  'text-size', 'dark-page', 'focus',
  'title-page', 'export-pdf',
];

export const defaultPreferences: Preferences = {
  recent: [],

  filmView: 'cards',
  filmOrder: 'edited',
  pinnedFilms: [],
  archivedFilms: [],

  theme: 'dark',
  palette: 'Graphite',
  darkness: normalDarkness,
  lightness: normalLightness,
  accent: '',
  desk: '',
  strongContrast: false,
  interfaceSize: 1,
  textSize: 1,
  tooltips: true,
  statusBar: ['page', 'scene', 'words', 'scenes'],

  pageView: true,
  darkPage: false,
  typewriter: false,
  highlightLine: false,
  showTags: true,
  offerTones: true,
  autoTag: false,
  showShots: true,
  showStructure: true,
  showNotes: true,
  showDoneNotes: true,
  noteColour: 'yellow',
  highlightColour: 'yellow',
  scrollTogether: false,
  fadeInFocus: false,
  zoom: 1,
  spellcheck: true,
  dictionary: 'au',
  words: [],
  autocomplete: true,
  detection: 'automatic',
  formatPastes: true,
  smartQuotes: false,
  checksOff: [],

  goals: [],
  showGoals: true,
  keepWriting: true,
  statsOff: [],
  writingChart: { measure: 'words', range: 'week', isThisFilm: false },

  newPaper: 'a4',
  newSceneNumbers: true,
  newBoldHeadings: true,
  newHeader: '',
  newFooter: '',
  newWatermark: '',
  newCategories: startingCategories,
  newFrame: usualFrame,
  newShotLayout: '',

  shotLayouts: [],
  shotChoices: {},

  watermarks: [],

  projectsFolder: '',
  openLast: false,
  openAtPlace: true,
  autosave: 0,
  backupEvery: 5,
  backupCount: 30,
  backupLimitMB: 100,
  exportFolder: '',
  exportName: '[title]',
  keepInDrive: true,
  lookForUpdates: true,
  updateSeen: '',
  copyReminders: true,
  remindAfter: 0,

  topBar: startingTopBar,
  folded: [],
  dock: builtInWorkspaces[0]!.dock,
  workspace: builtInWorkspaces[0]!.name,
  dockBefore: null,
  workspaces: [],
  shortcuts: {},
};

type Check = (value: never) => boolean;
const oneOf = (...allowed: unknown[]) => ((value) => allowed.includes(value)) as Check;
const between = (least: number, most: number) => ((value: number) => value >= least && value <= most) as Check;
const colour = ((value: string) => value === '' || isColour(value)) as Check;
const allText = ((value: object) => Object.values(value).every((one) => typeof one === 'string')) as Check;

/** What makes sense, for settings where being the right kind of thing isn't enough. */
const checks: Partial<Record<keyof Preferences, Check>> = {
  recent: allText,
  filmView: oneOf('cards', 'list'),
  filmOrder: oneOf(...Object.keys(filmOrders)),
  pinnedFilms: allText,
  archivedFilms: allText,
  theme: oneOf('dark', 'light', 'auto'),
  darkness: between(0, 100),
  lightness: between(0, 100),
  accent: colour,
  desk: colour,
  interfaceSize: between(0.75, 1.75),
  textSize: between(0.75, 1.5),
  statusBar: allText,
  zoom: between(0.25, 4),
  dictionary: oneOf('au', 'gb', 'us'),
  words: allText,
  detection: oneOf('automatic', 'ask', 'off'),
  noteColour: oneOf(...stickyColours),
  highlightColour: oneOf(...stickyColours),
  checksOff: allText,
  goals: ((value: Goal[]) => value.every((one) => typeof one === 'object' && one !== null && isGoal(one))) as Check,
  statsOff: allText,
  writingChart: isChartView as Check,
  newPaper: oneOf('a4', 'letter'),
  newCategories: ((value: ItemCategory[]) =>
    value.every((one) => typeof one?.id === 'string' && typeof one.name === 'string' && isColour(one.colour))) as Check,
  newFrame: ((value: string) => readFrame(value) !== null) as Check,
  shotLayouts: ((value: ShotLayout[]) =>
    value.every(
      (one) => typeof one?.name === 'string' && Array.isArray(one.columns) && one.columns.every((column) => typeof column?.key === 'string'),
    )) as Check,
  shotChoices: ((value: object) =>
    Object.values(value).every((one) => Array.isArray(one) && one.every((choice) => typeof choice === 'string'))) as Check,
  watermarks: ((value: SavedMark[]) =>
    value.every((one) => typeof one?.name === 'string' && typeof one.design === 'object' && one.design !== null)) as Check,
  autosave: between(0, 600),
  backupEvery: between(1, 1440),
  backupCount: between(1, 1000),
  backupLimitMB: between(1, 100_000),
  topBar: allText,
  folded: allText,
  dockBefore: ({ dock, workspace, zoom }: LayoutBefore) =>
    readDock(dock) !== null && typeof workspace === 'string' && typeof zoom === 'number',
  shortcuts: allText,
};

/** Reads saved settings. Anything that's missing or doesn't make sense goes back to normal. */
export function readPreferences(saved: unknown): Preferences {
  const found = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>;
  const good = Object.entries(defaultPreferences).filter(([key, normal]) => {
    const value = found[key];
    if (typeof value !== typeof normal || value === null || Array.isArray(value) !== Array.isArray(normal)) return false;
    return checks[key as keyof Preferences]?.(value as never) ?? true;
  });
  return { ...defaultPreferences, ...Object.fromEntries(good.map(([key]) => [key, found[key]])) };
}
