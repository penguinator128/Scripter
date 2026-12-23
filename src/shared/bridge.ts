import type { Command, MenuState } from './commands';
import type { ScriptFormat } from './convert';
import type { Preferences } from './preferences';
import type { Project } from './project';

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
}

export interface Home {
  recent: RecentProject[];
  /** Work that was still open when the app stopped unexpectedly. */
  recoverable: CopyInfo[];
}

/** The window never sends a path. It picks from things the app has offered it. */
export type OpenSource =
  | { from: 'dialog' }
  | { from: 'recent'; index: number }
  /** A project double-clicked in Finder or File Explorer. */
  | { from: 'outside' }
  | { from: 'recovery'; key: string }
  | { from: 'backup'; key: string };

export type OpenResult =
  | { kind: 'opened'; project: Project; name: string; isDraft: boolean }
  | { kind: 'cancelled' }
  | { kind: 'problem'; message: string };

export type ImportResult =
  | { kind: 'read'; name: string; format: ScriptFormat; text: string }
  | { kind: 'cancelled' }
  | { kind: 'problem'; message: string };

export type ExportFormat = 'pdf' | ScriptFormat;

export type SaveResult =
  | { kind: 'saved'; at: number; name: string; changedElsewhere: boolean }
  | { kind: 'draft'; at: number }
  | { kind: 'problem'; reason: 'missing' | 'failed'; message: string; isSafe: boolean };

/** Everything the window is allowed to ask the app for. Keep this list short. */
export interface Bridge {
  start(): Promise<StartInfo>;
  getHome(): Promise<Home>;
  newProject(): Promise<void>;
  openProject(source: OpenSource): Promise<OpenResult>;
  save(project: Project): Promise<SaveResult>;
  /** Asks where to save. Null means you changed your mind. */
  saveAs(project: Project, suggestedName: string): Promise<SaveResult | null>;
  askAboutDraft(): Promise<'save' | 'discard' | 'cancel'>;
  discardDraft(projectId: string): Promise<void>;
  listBackups(): Promise<CopyInfo[]>;
  /** Keeps a safety copy right now, before a big change. */
  keepBackup(project: Project): Promise<void>;
  /** Reads an older version, after keeping a copy of the version you have now. */
  readBackup(key: string, current: Project): Promise<OpenResult>;
  /** Asks for a script from another app, and gives back the words in it. */
  readImport(): Promise<ImportResult>;
  /** Asks where to put a copy in another format. Null means you changed your mind. */
  saveExport(contents: Uint8Array, suggestedName: string, format: ExportFormat): Promise<SaveResult | null>;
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
