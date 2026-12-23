import { readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Project } from '../../shared/project';
import { type Copy, CopyFolder } from './copies';
import { decodeProject, encodeProject } from './project-file';
import { safeWrite } from './safe-write';

export const extension = 'scripter';
const timeBetweenBackups = 5 * 60 * 1000;

export type SaveOutcome =
  | { kind: 'saved'; at: number; changedElsewhere: boolean }
  /** There's no file yet, so it's kept in the app's own folder until you choose where it goes. */
  | { kind: 'draft'; at: number }
  /** The project's file couldn't be written. `isSafe` says whether a recovery copy was. */
  | { kind: 'problem'; reason: 'missing' | 'failed'; message: string; isSafe: boolean };

export function projectName(path: string): string {
  return basename(path).replace(new RegExp(`\\.${extension}$`, 'i'), '');
}

/**
 * Looks after the one project that's open: where its file is, its backups, and the recovery copy.
 * It knows nothing about the window, so syncing could be added here later.
 */
export class ProjectStore {
  readonly backups: CopyFolder;
  readonly recovery: CopyFolder;
  #path: string | null = null;
  #lastSeen: string | null = null;
  #lastBackup = 0;
  #name = 'Untitled';
  #queue: Promise<unknown> = Promise.resolve();

  constructor(
    folder: string,
    private readonly backupLimit: () => number,
  ) {
    this.backups = new CopyFolder(join(folder, 'Backups'));
    this.recovery = new CopyFolder(join(folder, 'Recovery'));
  }

  get path(): string | null {
    return this.#path;
  }

  /** Starts a project that has no file yet. */
  startDraft(name = 'Untitled'): void {
    this.#path = null;
    this.#lastSeen = null;
    this.#lastBackup = 0;
    this.#name = name;
  }

  async open(path: string): Promise<Project> {
    const bytes = await readFile(path);
    const project = decodeProject(bytes);
    await this.#useFile(path);
    return project;
  }

  save(project: Project): Promise<SaveOutcome> {
    return this.#inTurn(async () => {
      const bytes = encodeProject(project);
      if (!this.#path) {
        await this.#keepForRecovery(project.id, bytes);
        return { kind: 'draft', at: Date.now() };
      }
      try {
        const seen = await fingerprint(this.#path);
        if (!seen) {
          const message = `“${this.#name}” has been moved, renamed or deleted, or its drive isn't connected.`;
          return await this.#problem('missing', message, project.id, bytes);
        }
        const changedElsewhere = this.#lastSeen !== null && seen !== this.#lastSeen;
        await this.#backUpFile(project.id, changedElsewhere);
        await safeWrite(this.#path, bytes);
        this.#lastSeen = await fingerprint(this.#path);
        await this.clearRecovery(project.id);
        return { kind: 'saved', at: Date.now(), changedElsewhere };
      } catch (error) {
        return await this.#problem('failed', explain(error), project.id, bytes);
      }
    });
  }

  saveAs(project: Project, path: string): Promise<SaveOutcome> {
    return this.#inTurn(async () => {
      const bytes = encodeProject(project);
      try {
        // Saving over another project keeps a copy of what was there.
        const existing = await readFile(path).catch(() => null);
        if (existing) await this.#backUp(project.id, projectName(path), existing);
        await safeWrite(path, bytes);
        await this.#useFile(path);
        await this.clearRecovery(project.id);
        return { kind: 'saved', at: Date.now(), changedElsewhere: false };
      } catch (error) {
        return await this.#problem('failed', explain(error), project.id, bytes);
      }
    });
  }

  /** Keeps a copy right now, before something big such as restoring an older version. */
  backUpNow(project: Project): Promise<void> {
    return this.#inTurn(() => this.#backUp(project.id, this.#name, encodeProject(project)));
  }

  /** Closes a draft you chose not to save. It moves to the backups, in case you change your mind. */
  discardDraft(projectId: string): Promise<void> {
    return this.#inTurn(async () => {
      const [newest] = (await this.recovery.list()).filter((copy) => copy.projectId === projectId);
      if (newest) {
        await this.#backUp(projectId, newest.projectName, await this.recovery.read(newest.key));
      }
      await this.clearRecovery(projectId);
    });
  }

  async clearRecovery(projectId: string): Promise<void> {
    const copies = await this.recovery.list();
    await this.recovery.remove(copies.filter((copy) => copy.projectId === projectId));
  }

  async readCopy(folder: CopyFolder, key: string): Promise<{ project: Project; copy: Copy }> {
    const copy = (await folder.list()).find((copy) => copy.key === key);
    if (!copy) throw new Error('That copy is no longer there.');
    return { project: decodeProject(await folder.read(key)), copy };
  }

  async #problem(
    reason: 'missing' | 'failed',
    message: string,
    projectId: string,
    bytes: Uint8Array,
  ): Promise<SaveOutcome> {
    const isSafe = await this.#keepForRecovery(projectId, bytes).then(
      () => true,
      () => false,
    );
    return { kind: 'problem', reason, message, isSafe };
  }

  async #useFile(path: string): Promise<void> {
    this.#path = path;
    this.#name = projectName(path);
    this.#lastSeen = await fingerprint(path);
    this.#lastBackup = 0;
  }

  async #backUpFile(projectId: string, mustBackUp: boolean): Promise<void> {
    if (!mustBackUp && Date.now() - this.#lastBackup < timeBetweenBackups) return;
    try {
      await this.#backUp(projectId, this.#name, await readFile(this.#path!));
      this.#lastBackup = Date.now();
    } catch (error) {
      // A missed backup shouldn't stop your latest words being saved, unless it would mean
      // writing over a version that isn't kept anywhere else.
      if (mustBackUp) throw error;
    }
  }

  async #backUp(projectId: string, name: string, bytes: Uint8Array): Promise<void> {
    await this.backups.add(projectId, name, bytes);
    await this.backups.tidy(this.backupLimit());
  }

  async #keepForRecovery(projectId: string, bytes: Uint8Array): Promise<void> {
    const kept = await this.recovery.add(projectId, this.#name, bytes);
    const copies = await this.recovery.list();
    await this.recovery.remove(
      copies.filter((copy) => copy.projectId === projectId && copy.key !== kept.key),
    );
  }

  /** Saves wait for each other, so two can never write the same file at once. */
  #inTurn<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(work);
    this.#queue = result.catch(() => {});
    return result;
  }
}

/** Changes whenever something else writes the file. */
async function fingerprint(path: string): Promise<string | null> {
  try {
    const { mtimeMs, size } = await stat(path);
    return `${mtimeMs} ${size}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

function explain(error: unknown): string {
  switch ((error as NodeJS.ErrnoException).code) {
    case 'ENOSPC':
      return "There's no storage space left on this disk.";
    case 'EPERM':
    case 'EACCES':
    case 'EROFS':
      return "The app isn't allowed to write in that folder.";
    default:
      return `The file couldn't be written (${error instanceof Error ? error.message : error}).`;
  }
}
