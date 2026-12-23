/** Settings that belong to this computer, not to a project. */
export interface Preferences {
  /** Projects opened lately, newest first. */
  recent: string[];
  backupLimitMB: number;
  showScenes: boolean;
  showDetails: boolean;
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
  showScenes: true,
  showDetails: true,
  pageView: true,
  darkPage: false,
  typewriter: false,
  spellcheck: true,
  zoom: 1,
  words: [],
};
