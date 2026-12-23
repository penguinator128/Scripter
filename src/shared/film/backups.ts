import type { CopyInfo } from '../bridge';

/** How long you write before the version you started with is kept as a backup. */
export const timeBetweenBackups = 5 * 60 * 1000;

const newestToKeep = 30;
const day = 24 * 60 * 60 * 1000;

/**
 * Which backups to let go. Each project keeps its newest ones, then one a day before that. If that's
 * still over the limit, the oldest go first, but every project always keeps its newest.
 */
export function copiesToRemove(newestFirst: CopyInfo[], limitInBytes: number): CopyInfo[] {
  const remove = new Set<CopyInfo>();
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
  const newest = new Set<CopyInfo>();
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
