import { readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { safeWrite } from './safe-write';

/** A saved copy of a project, kept in the app's own folder. */
export interface Copy {
  /** The file's name inside its folder. The window uses it to say which copy it wants. */
  key: string;
  projectId: string;
  projectName: string;
  savedAt: number;
  size: number;
}

const newestToKeep = 30;
const day = 24 * 60 * 60 * 1000;
const fileName = /^(\d+) ([a-z0-9]+) (.*)\.scripter$/;

/** A folder of copies named by time, project and name, such as "1766478000000 k3j9 My Film.scripter". */
export class CopyFolder {
  constructor(readonly folder: string) {}

  async list(): Promise<Copy[]> {
    const names = await readdir(this.folder).catch(() => []);
    const copies: Copy[] = [];
    for (const key of names) {
      const match = fileName.exec(key);
      if (!match) continue;
      const file = await stat(join(this.folder, key)).catch(() => null);
      if (!file) continue;
      const [, savedAt, projectId, projectName] = match;
      copies.push({
        key,
        projectId: projectId!,
        projectName: projectName!,
        savedAt: Number(savedAt),
        size: file.size,
      });
    }
    return copies.sort((a, b) => b.savedAt - a.savedAt);
  }

  async add(projectId: string, projectName: string, contents: Uint8Array): Promise<Copy> {
    const savedAt = Date.now();
    const safeName = projectName.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 80);
    const key = `${savedAt} ${projectId} ${safeName || 'Untitled'}.scripter`;
    await safeWrite(join(this.folder, key), contents);
    return { key, projectId, projectName: safeName, savedAt, size: contents.length };
  }

  /** Only reads files that are really in this folder, whatever it's asked for. */
  async read(key: string): Promise<Uint8Array> {
    const copy = (await this.list()).find((copy) => copy.key === key);
    if (!copy) throw new Error('That copy is no longer there.');
    return readFile(join(this.folder, copy.key));
  }

  async remove(copies: Copy[]): Promise<void> {
    for (const { key } of copies) await rm(join(this.folder, key), { force: true });
  }

  /**
   * Keeps each project's newest copies, then one a day before that. If that's still over the limit,
   * the oldest go first, but every project always keeps its newest copy.
   */
  async tidy(limitInBytes: number): Promise<void> {
    const copies = await this.list();
    await this.remove(copiesToRemove(copies, limitInBytes));
  }
}

export function copiesToRemove(newestFirst: Copy[], limitInBytes: number): Copy[] {
  const remove = new Set<Copy>();
  const kept = new Map<string, number>();
  const daysKept = new Set<string>();
  for (const copy of newestFirst) {
    const count = kept.get(copy.projectId) ?? 0;
    const dayKey = `${copy.projectId} ${Math.floor(copy.savedAt / day)}`;
    if (count >= newestToKeep && daysKept.has(dayKey)) {
      remove.add(copy);
      continue;
    }
    kept.set(copy.projectId, count + 1);
    daysKept.add(dayKey);
  }

  const remaining = newestFirst.filter((copy) => !remove.has(copy));
  let total = remaining.reduce((sum, { size }) => sum + size, 0);
  const newest = new Set<Copy>();
  const seen = new Set<string>();
  for (const copy of remaining) {
    if (!seen.has(copy.projectId)) newest.add(copy);
    seen.add(copy.projectId);
  }
  for (const copy of remaining.toReversed()) {
    if (total <= limitInBytes) break;
    if (newest.has(copy)) continue;
    remove.add(copy);
    total -= copy.size;
  }
  return [...remove];
}
