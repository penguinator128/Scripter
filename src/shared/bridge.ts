import type { Command, MenuState } from './commands';
import type { ScriptFormat } from './convert';
import type { FilmChange, Parts } from './film/parts';
import type { Preferences } from './preferences';

export interface RecentProject {
  name: string;
  folder: string;
}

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
}

export interface Home {
  recent: RecentProject[];
  /** Work that didn't reach its file before the app stopped suddenly. */
  recoverable: CopyInfo[];
}

/** The window never sends a path. It picks from things the app has offered it. */
export type OpenSource =
  | { from: 'dialog' }
  | { from: 'recent'; index: number }
  /** A project double-clicked in Finder or File Explorer. */
  | { from: 'outside' }
  /** The film that was open when the app stopped suddenly. */
  | { from: 'interrupted' }
  | { from: 'recovery'; key: string }
  | { from: 'backup'; key: string };

export type OpenResult =
  | { kind: 'opened'; film: number; parts: Parts; name: string; isRecovered: boolean }
  | { kind: 'cancelled' }
  | { kind: 'problem'; message: string };

export type ImportResult =
  | { kind: 'read'; name: string; format: ScriptFormat; text: string }
  | { kind: 'cancelled' }
  | { kind: 'problem'; message: string };

export type ExportFormat = 'pdf' | ScriptFormat;

export type SaveResult =
  | { kind: 'saved'; at: number; name: string; changedElsewhere: boolean }
  /** Only the safety copy was written. The file itself comes a little later. */
  | { kind: 'kept'; at: number }
  | { kind: 'problem'; reason: 'no-file' | 'missing' | 'failed'; message: string; isSafe: boolean };

/** Everything the window is allowed to ask the app for. Keep this list short. */
export interface Bridge {
  start(): Promise<StartInfo>;
  getHome(): Promise<Home>;
  /** Makes a new film in your projects folder. `isNew` means it can go again if it's left blank. */
  createFilm(parts: Parts, name: string, isNew: boolean): Promise<{ film: number; name: string; result: SaveResult }>;
  openFilm(source: OpenSource): Promise<OpenResult>;
  /** Saves what's changed. Without `isFull`, only the safety copy is written, which is quicker. */
  save(film: number, change: FilmChange, isFull: boolean): Promise<SaveResult>;
  /** Asks where to save. Null means you changed your mind. */
  saveAs(film: number, change: FilmChange, suggestedName: string): Promise<SaveResult | null>;
  renameFilm(film: number, name: string): Promise<{ kind: 'renamed'; name: string } | { kind: 'problem'; message: string }>;
  closeFilm(film: number, isBlank: boolean): Promise<void>;
  listBackups(): Promise<CopyInfo[]>;
  /** Keeps a safety copy right now, before a big change. */
  keepBackup(film: number, change: FilmChange): Promise<void>;
  readBackup(key: string): Promise<{ kind: 'read'; parts: Parts } | { kind: 'problem'; message: string }>;
  /** Asks for a script from another app, and gives back the words in it. */
  readImport(): Promise<ImportResult>;
  /** Asks where to put a copy in another format. Null means you changed your mind. */
  saveExport(contents: Uint8Array, suggestedName: string, format: ExportFormat, film: number | null): Promise<SaveResult | null>;
  changePreferences(change: Partial<Preferences>): Promise<void>;
  setMenu(state: MenuState): void;
  setTitle(title: string): void;
  setTheme(theme: Preferences['theme']): void;
  /** Answers a request to close, once everything is saved. "wait" means you're being asked about it. */
  finishClosing(answer: 'close' | 'stay' | 'wait'): void;

  onCommand(listener: (command: Command) => void): void;
  onOpenFromOutside(listener: () => void): void;
  onCloseRequest(listener: () => void): void;
}

declare global {
  interface Window {
    bridge: Bridge;
  }
}
