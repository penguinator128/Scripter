import { readFile, stat } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { app, type BrowserWindow, dialog, type IpcMainInvokeEvent, ipcMain } from 'electron';
import type {
  CopyInfo,
  ExportFormat,
  Home,
  ImportResult,
  OpenResult,
  OpenSource,
  RecentProject,
  SaveResult,
} from '../shared/bridge';
import type { Preferences } from '../shared/preferences';
import type { Project } from '../shared/project';
import { newId } from '../shared/script/schema';
import type { PreferenceFile } from './storage/preferences';
import { ProjectFileError } from './storage/project-file';
import { extension, projectName, ProjectStore, type SaveOutcome } from './storage/project-store';
import { safeWrite } from './storage/safe-write';

const mostRecent = 8;
const projectFilter = { name: `${app.name} project`, extensions: [extension] };

/** The only kinds of file the window can save. */
const exportFilters: Record<ExportFormat, { name: string; extensions: string[] }> = {
  pdf: { name: 'PDF', extensions: ['pdf'] },
  fdx: { name: 'Final Draft', extensions: ['fdx'] },
  fountain: { name: 'Fountain', extensions: ['fountain'] },
};
const biggestImport = 50e6;

/** Connects the window's requests to the project files. Every path is chosen here, never by the window. */
export class Projects {
  readonly #store: ProjectStore;
  /** A project double-clicked in Finder or File Explorer, waiting to be opened. */
  #fromOutside: string | null = null;

  constructor(
    folder: string,
    private readonly preferences: PreferenceFile,
    private readonly getWindow: () => BrowserWindow | null,
  ) {
    this.#store = new ProjectStore(folder, () => preferences.current.backupLimitMB * 1e6);
  }

  openFromOutside(path: string): void {
    this.#fromOutside = path;
    this.getWindow()?.webContents.send('open-from-outside');
  }

  listen(): void {
    const answer = <Arguments extends unknown[], Answer>(
      channel: string,
      work: (...details: Arguments) => Answer,
    ) => {
      ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...details: unknown[]) => {
        if (event.sender !== this.getWindow()?.webContents) throw new Error('Unknown window');
        return work(...(details as Arguments));
      });
    };

    answer('get-home', () => this.#home());
    answer('new-project', () => this.#store.startDraft());
    answer('open-project', (source: OpenSource) => this.#open(source));
    answer('save', async (project: Project) => this.#describe(await this.#store.save(project)));
    answer('save-as', (project: Project, name: string) => this.#saveAs(project, name));
    answer('ask-about-draft', () => this.#askAboutDraft());
    answer('discard-draft', (projectId: string) => this.#store.discardDraft(projectId));
    answer('list-backups', (): Promise<CopyInfo[]> => this.#store.backups.list());
    answer('keep-backup', (project: Project) => this.#store.backUpNow(project));
    answer('read-backup', (key: string, current: Project) => this.#readBackup(key, current));
    answer('read-import', () => this.#readImport());
    answer('save-export', (contents: Uint8Array, name: string, format: ExportFormat) =>
      this.#saveExport(contents, name, format),
    );
    answer('change-preferences', async (change: Partial<Preferences>) => {
      // The list of recent files is only ever changed here, because it's used to open them.
      const { recent: _recent, ...allowed } = change;
      await this.preferences.change(allowed);
      if (change.backupLimitMB) await this.#store.backups.tidy(change.backupLimitMB * 1e6);
    });
  }

  recent(): RecentProject[] {
    return this.preferences.current.recent.map((path) => ({
      name: projectName(path),
      folder: basename(dirname(path)),
    }));
  }

  async #home(): Promise<Home> {
    return { recent: this.recent(), recoverable: await this.#store.recovery.list() };
  }

  async #open(source: OpenSource): Promise<OpenResult> {
    try {
      switch (source.from) {
        case 'recovery': {
          const { project, copy } = await this.#store.readCopy(this.#store.recovery, source.key);
          this.#store.startDraft(copy.projectName);
          return { kind: 'opened', project, name: copy.projectName, isDraft: true };
        }
        case 'backup': {
          const { project, copy } = await this.#store.readCopy(this.#store.backups, source.key);
          this.#store.startDraft(copy.projectName);
          // A new ID, so the original project and this copy keep separate backups.
          const separate = { ...project, id: newId() };
          return { kind: 'opened', project: separate, name: copy.projectName, isDraft: true };
        }
        default: {
          const path = await this.#choosePath(source);
          if (!path) return { kind: 'cancelled' };
          const project = await this.#store.open(path);
          await this.#remember(path);
          return { kind: 'opened', project, name: projectName(path), isDraft: false };
        }
      }
    } catch (error) {
      return { kind: 'problem', message: explainOpening(error) };
    }
  }

  async #choosePath(source: OpenSource): Promise<string | null> {
    if (source.from === 'recent') return this.preferences.current.recent[source.index] ?? null;
    if (source.from === 'outside') {
      const path = this.#fromOutside;
      this.#fromOutside = null;
      return path;
    }
    const { filePaths } = await dialog.showOpenDialog(this.getWindow()!, {
      filters: [projectFilter],
      properties: ['openFile'],
    });
    return filePaths[0] ?? null;
  }

  async #saveAs(project: Project, suggestedName: string): Promise<SaveResult | null> {
    const current = this.#store.path;
    const folder = current ? dirname(current) : app.getPath('documents');
    const path = await this.#askWhere(join(folder, fileNameFor(suggestedName, extension)), projectFilter);
    if (!path) return null;
    const outcome = await this.#store.saveAs(project, path);
    if (outcome.kind === 'saved') await this.#remember(path);
    return this.#describe(outcome);
  }

  async #askWhere(
    defaultPath: string,
    filter: { name: string; extensions: string[] },
  ): Promise<string | null> {
    const { filePath, canceled } = await dialog.showSaveDialog(this.getWindow()!, {
      defaultPath,
      filters: [filter],
    });
    if (canceled || !filePath) return null;
    const ending = `.${filter.extensions[0]}`;
    return filePath.toLowerCase().endsWith(ending) ? filePath : filePath + ending;
  }

  #describe(outcome: SaveOutcome): SaveResult {
    if (outcome.kind !== 'saved') return outcome;
    return { ...outcome, name: projectName(this.#store.path!) };
  }

  async #askAboutDraft(): Promise<'save' | 'discard' | 'cancel'> {
    const { response } = await dialog.showMessageBox(this.getWindow()!, {
      type: 'question',
      message: 'Do you want to save this script as a file?',
      detail: "If you don't, you can still find it later in File > Restore Backup.",
      buttons: ['Save…', "Don't Save", 'Cancel'],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    });
    return (['save', 'discard', 'cancel'] as const)[response] ?? 'cancel';
  }

  async #readBackup(key: string, current: Project): Promise<OpenResult> {
    try {
      const { project, copy } = await this.#store.readCopy(this.#store.backups, key);
      await this.#store.backUpNow(current);
      return { kind: 'opened', project, name: copy.projectName, isDraft: false };
    } catch (error) {
      return { kind: 'problem', message: explainOpening(error) };
    }
  }

  async #readImport(): Promise<ImportResult> {
    const { filePaths } = await dialog.showOpenDialog(this.getWindow()!, {
      filters: [{ name: 'Final Draft or Fountain', extensions: ['fdx', 'fountain', 'spmd', 'txt'] }],
      properties: ['openFile'],
    });
    const path = filePaths[0];
    if (!path) return { kind: 'cancelled' };
    try {
      if ((await stat(path)).size > biggestImport) {
        return { kind: 'problem', message: 'That file is too big to be a script.' };
      }
      const bytes = await readFile(path);
      const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
      const ending = extname(path);
      return {
        kind: 'read',
        name: basename(path, ending),
        format: ending.toLowerCase() === '.fdx' ? 'fdx' : 'fountain',
        text: new TextDecoder(encoding).decode(bytes),
      };
    } catch (error) {
      return { kind: 'problem', message: explainOpening(error) };
    }
  }

  async #saveExport(
    contents: Uint8Array,
    suggestedName: string,
    format: ExportFormat,
  ): Promise<SaveResult | null> {
    const filter = exportFilters[format];
    if (!filter) throw new Error('Unknown format');
    const folder = this.#store.path ? dirname(this.#store.path) : app.getPath('documents');
    const path = await this.#askWhere(join(folder, fileNameFor(suggestedName, filter.extensions[0]!)), filter);
    if (!path) return null;
    try {
      await safeWrite(path, contents);
      return { kind: 'saved', at: Date.now(), name: basename(path), changedElsewhere: false };
    } catch {
      const message = "The file couldn't be saved there. If it's open in another app, close it first.";
      return { kind: 'problem', reason: 'failed', message, isSafe: true };
    }
  }

  async #remember(path: string): Promise<void> {
    const others = this.preferences.current.recent.filter((recent) => recent !== path);
    await this.preferences.change({ recent: [path, ...others].slice(0, mostRecent) });
    app.addRecentDocument(path);
  }
}

function fileNameFor(name: string, ending: string): string {
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  return `${safe.slice(0, 100) || 'Untitled'}.${ending}`;
}

function explainOpening(error: unknown): string {
  if (error instanceof ProjectFileError) return error.message;
  if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
    return "That project isn't there any more. It may have been moved, renamed or deleted.";
  }
  return `That project couldn't be opened (${error instanceof Error ? error.message : error}).`;
}
