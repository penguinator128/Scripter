import type { CopyInfo } from '../bridge';
import type { Preferences } from '../preferences';

/** What you've chosen in Settings about backups. */
export interface BackupLimits {
  /** How long you write before the version you started with is kept, in milliseconds. */
  every: number;
  /** How many of each film's newest backups to keep. */
  newest: number;
  bytes: number;
}

export const backupLimits = (chosen: Pick<Preferences, 'backupEvery' | 'backupCount' | 'backupLimitMB'>): BackupLimits => ({
  every: chosen.backupEvery * 60 * 1000,
  newest: chosen.backupCount,
  bytes: chosen.backupLimitMB * 1e6,
});

const day = 24 * 60 * 60 * 1000;

/**
 * Which backups to let go. Each project keeps its newest ones, then one a day before that. If that's
 * still over the limit, the oldest go first, but every project always keeps its newest.
 */
export function copiesToRemove(newestFirst: CopyInfo[], { newest: newestToKeep, bytes }: BackupLimits): CopyInfo[] {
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
    if (total <= bytes) break;
    if (newest.has(copy)) continue;
    remove.add(copy);
    total -= copy.size;
  }
  return [...remove];
}
