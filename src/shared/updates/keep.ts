import type { BackupSet } from './state';

/** How many to keep of the ones made before an update, and of the ones made before bringing one back. */
const most = { update: 3, bringBack: 2 };

/**
 * Which backups to let go. The newest few stay for as long as there's room for them, and the newest
 * one made before an update always does.
 */
export function setsToRemove(newestFirst: BackupSet[], bytes: number): BackupSet[] {
  const isForUpdate = ({ before }: BackupSet) => before !== null;
  const updates = newestFirst.filter(isForUpdate).slice(0, most.update);
  const wanted = new Set([...updates, ...newestFirst.filter((set) => !isForUpdate(set)).slice(0, most.bringBack)]);
  let total = 0;
  for (const set of newestFirst) {
    if (!wanted.has(set)) continue;
    total += set.size;
    if (total > bytes && set !== updates[0] && set !== newestFirst[0]) wanted.delete(set);
  }
  return newestFirst.filter((set) => !wanted.has(set));
}
