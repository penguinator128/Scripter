import type { Command, MenuState } from './commands';
import type { ImportFile, ScriptFormat } from './convert';
import type { DriveBridge, DriveState } from './drive/state';
import type { FilmChange, Parts } from './film/parts';
import type { FilmSummary } from './film/summary';
import type { Preferences } from './preferences';
import type { UpdateBridge } from './updates/state';
import type { WritingDays } from './writing/days';

/** A film on the first screen. */
export interface FilmCard extends Omit<FilmSummary, 'title' | 'picture'> {
  /** Stands for its file. The window never sees where that is. */
  key: string;
  name: string;
  /** The folder it's in, when that isn't simply your projects folder. */
  folder: string | null;
  /** A small JPEG. */
  picture: Uint8Array | null;
}

/** What the first screen can do with a film without opening it. */
export type FilmAction =
  | { kind: 'rename'; name: string }
  | { kind: 'duplicate' }
  /** `isEverywhere` takes it out of Google Drive as well. */
  | { kind: 'delete'; isEverywhere: boolean };

export interface CopyInfo {
  key: string;
  projectId: string;
  projectName: string;
  savedAt: number;
  size: number;
}

export interface StartInfo {
  version: string;
  isMac: boolean;
  preferences: Preferences;
  /** Something about this copy that's worth fixing, or null. */
  advice: string | null;
  /** The film that was open when the app stopped suddenly, if it did. */
  interrupted: { name: string; isAutomatic: boolean } | null;
  /** How Google Drive's going. Null when it hasn't been set up, and then nothing about it is shown. */
  drive: DriveState | null;
  /** Whether you had another version last time, so there might be a backup to make before anything opens. */
  isNewVersion: boolean;
}

/** Where things are kept, for Settings. */
export interface Places {
  /** Folders on this computer. Null on the website, which keeps everything in the browser. */
  folders: { projects: string; exports: string | null; backups: string } | null;
  backups: { count: number; size: number };
  /** How much room the website is using. Null where the browser won't say. */
  used: number | null;
  /** Whether the website opens without the internet yet. Null for the desktop app, which always does. */
  offline: 'ready' | 'coming' | 'never' | null;
}

export type FolderName = keyof NonNullable<Places['folders']>;

export interface Home {
  films: FilmCard[];
  /** Files that look like films but couldn't be read, and why. */
  problems: { name: string; message: string }[];
  /** The names of the films you've opened lately, for the menu. */
  recent: string[];
  /** Work that didn't reach its file before the app stopped suddenly. */
  recoverable: CopyInfo[];
}

/** The window never sends a path. It picks from things the app has offered it. */
export type OpenSource =
  | { from: 'dialog' }
  | { from: 'home'; key: string }
  | { from: 'recent'; index: number }
  /** The film you were in last, opened by itself when the app starts. */
  | { from: 'last' }
  /** A project double-clicked in Finder or File Explorer. */
  | { from: 'outside' }
  /** The film that was open when the app stopped suddenly. */
  | { from: 'interrupted' }
  /** The film that was open before a new version went in. */
  | { from: 'updated' }
  | { from: 'recovery'; key: string }
  | { from: 'backup'; key: string }
  /** A newer version of the film that's open, from another computer. This one's still open until you close it. */
  | { from: 'drive'; film: number }
  /** On the website, your answer when the film in a file is here already. */
  | { from: 'chosen-file'; as: 'here' | 'separate' };

/** What a film's file is called, and the key its card has. */
export interface FileName {
  name: string;
  key: string;
}

export type OpenResult =
  | ({ kind: 'opened'; film: number; parts: Parts; isRecovered: boolean; note?: string } & FileName)
  | { kind: 'cancelled' }
  /** On the website, the film in the file is here already, with newer changes. */
  | { kind: 'newer-here'; name: string; savedAt: number }
  | { kind: 'problem'; message: string };

export type ImportResult =
  | ({ kind: 'read' } & ImportFile)
  | { kind: 'cancelled' }
  | { kind: 'problem'; message: string };

export type ExportFormat = 'pdf' | 'csv' | ScriptFormat;

/** One of several files being saved together. */
export interface ExportFile {
  name: string;
  contents: Uint8Array;
}

export type SaveResult =
  /** `newId` is there when it's now a film of its own, separate from the one it was saved from. */
  | ({ kind: 'saved'; at: number; changedElsewhere: boolean; newId?: string } & FileName)
  /** Only the safety copy was written. The file itself comes a little later. */
  | { kind: 'kept'; at: number }
  | { kind: 'problem'; reason: 'no-file' | 'missing' | 'failed'; message: string; isSafe: boolean };

export type ExportResult = { kind: 'saved'; name: string } | { kind: 'problem'; message: string };

/**
 * Everything the window is allowed to ask for: saving, files, menus and updates. There's one version
 * for the desktop app (src/preload and src/main) and one for the website (src/website). Everything
 * else is shared, so the two work the same way.
 */
export interface Bridge {
  start(): Promise<StartInfo>;
  getHome(): Promise<Home>;
  /** Does something to a film that isn't open. Gives back a message if it couldn't. */
  changeFilm(key: string, action: FilmAction): Promise<string | null>;
  /** Shows a film's file in Finder or File Explorer. */
  showFilm(key: string): void;
  /** Reads another film without opening it, by its own ID. */
  lookAtFilm(id: string): Promise<{ kind: 'read'; name: string; parts: Parts } | { kind: 'problem'; message: string }>;
  /** Makes a new film in your projects folder. `isNew` means it can go again if it's left blank. */
  createFilm(parts: Parts, name: string, isNew: boolean): Promise<{ film: number; result: SaveResult } & FileName>;
  openFilm(source: OpenSource): Promise<OpenResult>;
  /** Saves what's changed. Without `isFull`, only the safety copy is written, which is quicker. */
  save(film: number, change: FilmChange, isFull: boolean): Promise<SaveResult>;
  /** Asks where to save. Null means you changed your mind. */
  saveAs(film: number, change: FilmChange, suggestedName: string): Promise<SaveResult | null>;
  renameFilm(film: number, name: string): Promise<({ kind: 'renamed' } & FileName) | { kind: 'problem'; message: string }>;
  closeFilm(film: number, isBlank: boolean): Promise<void>;
  listBackups(): Promise<CopyInfo[]>;
  /** Keeps a safety copy right now, before a big change. */
  keepBackup(film: number, change: FilmChange): Promise<void>;
  readBackup(key: string): Promise<{ kind: 'read'; parts: Parts } | { kind: 'problem'; message: string }>;
  /** Asks for a script from another app, and gives back the file just as it is. */
  readImport(): Promise<ImportResult>;
  /** Asks where to put a copy in another format. Null means you changed your mind. */
  saveExport(contents: Uint8Array, suggestedName: string, format: ExportFormat, film: number | null): Promise<ExportResult | null>;
  /** Puts several in a folder you choose, without replacing anything that's there. The website downloads them together. */
  saveExports(files: ExportFile[], suggestedName: string, format: ExportFormat, film: number | null): Promise<ExportResult | null>;
  changePreferences(change: Partial<Preferences>): Promise<void>;
  /** What you've written each day. It's kept on this computer, apart from your films. */
  getWriting(): Promise<WritingDays>;
  /** Adds what's just been written to that. */
  addWriting(more: WritingDays): Promise<void>;
  forgetWriting(): Promise<void>;
  getPlaces(): Promise<Places>;
  /** Asks which folder to use from now on. The answer is false if you changed your mind. */
  chooseFolder(name: Exclude<FolderName, 'backups'>): Promise<boolean>;
  /** Goes back to the usual folder. */
  resetFolder(name: Exclude<FolderName, 'backups'>): Promise<void>;
  /** Shows a folder in Finder or File Explorer. */
  showFolder(name: FolderName): void;
  setMenu(state: MenuState): void;
  setTitle(title: string): void;
  /** Makes the parts of the window the computer draws match. */
  setLook(look: { theme: Preferences['theme']; window: string; bar: string }): void;
  /** Answers a request to close, once everything is saved. "wait" means you're being asked about it. */
  finishClosing(answer: 'close' | 'stay' | 'wait'): void;
  showLicences(): void;
  /** Opens the guide in a web browser. */
  showGuide(): void;
  /** Cuts, copies or pastes in whatever has the cursor. False on the website, which has its own way. */
  edit(action: 'cut' | 'copy' | 'paste' | 'paste-plain'): boolean;
  /** When this film was last kept somewhere else, if it's time for a reminder. Only on the website. */
  needsCopy(film: number): Promise<{ since: number | null } | null>;
  /** Null when this copy of the website hasn't been set up for it. */
  drive: DriveBridge | null;
  updates: UpdateBridge;

  /**
   * An iPad or iPhone only hands a file over straight after a tap, when the website's on its Home
   * Screen. This asks for one. False means you changed your mind.
   */
  onFileReady(listener: (name: string) => Promise<boolean>): void;
  onCommand(listener: (command: Command) => void): void;
  onOpenFromOutside(listener: () => void): void;
  onCloseRequest(listener: () => void): void;
  /** The page might be about to go, with no time to wait. Hands over anything unsaved. Only on the website. */
  onHide(listener: () => { film: number; change: FilmChange } | null): void;
}

declare global {
  interface Window {
    bridge: Bridge;
  }
}
