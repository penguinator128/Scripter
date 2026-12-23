import type { Dock } from './dock';
import { builtInWorkspaces, type Workspace } from './workspaces';

/** Settings that belong to this computer, not to a project. */
export interface Preferences {
  /** Projects opened lately, newest first. */
  recent: string[];
  backupLimitMB: number;
  /** Where the panels are now. */
  dock: Dock;
  /** The workspace you last chose. */
  workspace: string;
  /** Workspaces you've saved. One with a built-in name replaces it. */
  workspaces: Workspace[];
  theme: 'dark' | 'light';
  ribbonTab: string;
  pageView: boolean;
  darkPage: boolean;
  typewriter: boolean;
  spellcheck: boolean;
  zoom: number;
  /** Words you've told the spellchecker are right. */
  words: string[];
}

export const defaultPreferences: Preferences = {
  recent: [],
  backupLimitMB: 100,
  dock: builtInWorkspaces[0]!.dock,
  workspace: builtInWorkspaces[0]!.name,
  workspaces: [],
  theme: 'dark',
  ribbonTab: 'Home',
  pageView: true,
  darkPage: false,
  typewriter: false,
  spellcheck: true,
  zoom: 1,
  words: [],
};
