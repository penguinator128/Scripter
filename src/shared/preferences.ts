import type { Dock } from './dock';
import { builtInWorkspaces, type Workspace } from './workspaces';

/** Settings that belong to this computer, not to a project. */
export interface Preferences {
  /** Projects opened lately, newest first. */
  recent: string[];
  /** Where new films are kept. Blank means the usual place, a folder in Documents. */
  projectsFolder: string;
  backupLimitMB: number;
  /** Where the panels are now. */
  dock: Dock;
  /** The workspace you last chose. */
  workspace: string;
  /** Workspaces you've saved. One with a built-in name replaces it. */
  workspaces: Workspace[];
  theme: 'dark' | 'light';
  /** The icons in your top bar, in order. */
  topBar: string[];
  pageView: boolean;
  darkPage: boolean;
  typewriter: boolean;
  spellcheck: boolean;
  zoom: number;
  /** Words you've told the spellchecker are right. */
  words: string[];
}

export const startingTopBar: string[] = [
  'undo', 'redo',
  'element-menu', 'element-scene', 'element-action', 'element-character', 'element-parenthetical', 'element-dialogue',
  'element-voiceover', 'element-transition', 'element-shot', 'element-quote', 'element-note',
  'bold', 'italic', 'underline', 'find',
  'cleanup', 'spellcheck',
  'scene-numbers', 'lock-pages',
  'panel-shots', 'panel-board',
  'text-size', 'page-view', 'dark-page', 'focus',
  'title-page', 'export-pdf',
];

export const defaultPreferences: Preferences = {
  recent: [],
  projectsFolder: '',
  backupLimitMB: 100,
  dock: builtInWorkspaces[0]!.dock,
  workspace: builtInWorkspaces[0]!.name,
  workspaces: [],
  theme: 'dark',
  topBar: startingTopBar,
  pageView: true,
  darkPage: false,
  typewriter: false,
  spellcheck: true,
  zoom: 1,
  words: [],
};
