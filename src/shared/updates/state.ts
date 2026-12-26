import type { Preferences } from '../preferences';
import type { VersionNotes } from './notes';

/** A version that came out after the one you have. */
export interface NewVersion {
  /** Its number or, on the website, exactly which copy of the website it is. */
  id: string;
  version: string;
  /** When it came out. The website doesn't say. */
  at: number | null;
  /** What's new in it and in any you've missed, with the newest first. */
  notes: VersionNotes[];
  /**
   * How it goes in. On Windows the download installs itself, on a Mac it opens for you to finish, and
   * the website only opens again. Anywhere else, there's the Releases page.
   */
  how: 'installer' | 'disk-image' | 'reload' | 'page';
  /** How big the download is, in bytes. */
  size: number | null;
}

export interface UpdateState {
  /** Null when you have the newest there is, as far as it knows. */
  newer: NewVersion | null;
  isLooking: boolean;
  /** "ready" means it's all here, and waiting for you to say so. */
  step: 'idle' | 'downloading' | 'ready' | 'installing';
  /** How much of it is here, from 0 to 1. */
  progress: number;
  /** When it last found out what the newest version is. */
  lastLooked: number | null;
  /** What went wrong, in plain English. */
  problem: string | null;
}

export const noUpdate: UpdateState = { newer: null, isLooking: false, step: 'idle', progress: 0, lastLooked: null, problem: null };

/** What happened to the version of the app since last time. */
export interface Updated {
  /** The version you had before. Null when it was too old to say. */
  from: string | null;
  /** False when a new version was on its way, but it's still the one from before. */
  isDone: boolean;
  /** The film that was open, to carry on where you were. */
  film: { name: string; view: 'film' | 'script' } | null;
  /** Why a backup couldn't be made first, if it couldn't. */
  problem: string | null;
}

/** Every film and your settings, just as they were at one moment. */
export interface BackupSet {
  key: string;
  madeAt: number;
  /** The version they were made with. Null when it was too old to say. */
  version: string | null;
  /** The version that was about to go in. Null when it was made before another backup was brought back. */
  before: string | null;
  films: number;
  hasSettings: boolean;
  /** The names of any films that couldn't be copied. */
  missed: string[];
  size: number;
}

export interface BackedUpFilm {
  /** Which one it is, in its own backup. */
  file: string;
  name: string;
  /** When it was last edited, or 0 when that isn't known. */
  editedAt: number;
  /** How the one you have now compares. */
  now: 'same' | 'changed' | 'gone' | 'damaged';
}

/** What to bring back from a backup. */
export interface Wanted {
  films: string[];
  settings: boolean;
}

export type InstallAnswer =
  /** It's on its way in, so the app's about to close or open again. */
  | { kind: 'leaving' }
  /** These films couldn't be copied, so nothing's happened yet. */
  | { kind: 'missed'; films: string[] }
  | { kind: 'problem'; message: string };

export type BringBackAnswer =
  /** The names of the films that are back, and of any that couldn't be. `undo` is there when that changed something. */
  | { kind: 'done'; films: string[]; missed: string[]; settings: Preferences | null; undo: string | null }
  | { kind: 'problem'; message: string };

/** New versions, and the backups made before each one goes in. */
export interface UpdateBridge {
  /**
   * Finishes whatever a new version needs before anything's opened, which is a backup if there isn't
   * one yet. Null when it's the same version as last time.
   */
  begin(): Promise<Updated | null>;
  /** Asks what the newest version is. */
  look(): Promise<void>;
  /** Downloads it, and checks that it's exactly the file on the Releases page. */
  download(): Promise<void>;
  stopDownload(): void;
  /** Makes a backup and then lets the new version in. Anything open has to be saved first. */
  install(view: 'film' | 'script', withoutMissed: boolean): Promise<InstallAnswer>;
  /** Opens a page in your web browser: every version there is, or how to finish an update. */
  openPage(page: 'releases' | 'steps'): void;
  /** The backups there are, with the newest first. */
  listSets(): Promise<BackupSet[]>;
  lookInSet(key: string): Promise<BackedUpFilm[]>;
  /** Puts films and settings back the way they were. What's there now is kept as a backup first. */
  bringBack(key: string, wanted: Wanted): Promise<BringBackAnswer>;
  /** Puts everything back how it was before that. */
  undoBringBack(undo: string): Promise<BringBackAnswer>;
  /** Shows a backup's own folder. */
  showSet(key: string): void;
  onState(listener: (state: UpdateState) => void): void;
}
