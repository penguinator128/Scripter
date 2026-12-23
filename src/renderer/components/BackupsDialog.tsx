import { useEffect, useState } from 'react';
import type { CopyInfo } from '../../shared/bridge';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { tip } from './controls';
import { Dialog } from './Dialog';
import { formatCount, formatDay, formatSize } from './format';
import { limits } from './settings/files';

/** Older versions of the film that's open, or of every film when none is. */
export function BackupsDialog({ app, session, onClose }: { app: App; session: Session | null; onClose: () => void }) {
  const { backupLimitMB } = useStore(app.preferences);
  const [backups, setBackups] = useState<CopyInfo[] | null>(null);
  const [isAll, setIsAll] = useState(!session);
  useEffect(() => {
    void window.bridge.listBackups().then(setBackups);
  }, []);

  const mine = backups?.filter(({ projectId }) => projectId === session?.id) ?? [];
  const others = new Map<string, CopyInfo[]>();
  for (const copy of backups ?? []) {
    if (copy.projectId !== session?.id) others.set(copy.projectId, [...(others.get(copy.projectId) ?? []), copy]);
  }
  const row = (copy: CopyInfo, isThisProject: boolean) => (
    <li key={copy.key}>
      <span>
        {formatDay(copy.savedAt)}
        <small>{formatSize(copy.size)}</small>
      </span>
      <span className="spring" />
      <button onClick={() => void app.restoreBackup(copy.key, false)} {...tip('Open a Copy', 'Opens it as a separate film')}>
        Open a Copy
      </button>
      {isThisProject && <button onClick={() => void app.restoreBackup(copy.key, true)}>Restore</button>}
    </li>
  );

  const { scripts = [] } = session?.index.value ?? {};
  const script = scripts.length > 1 && scripts.find(({ id }) => id === session?.script);

  return (
    <Dialog title={session ? 'Restore Backup' : 'Backups of Your Films'} onClose={onClose}>
      <p>
        {session
          ? `Backups are kept as you work. Restoring one replaces what’s in ${script ? `“${script.name}”` : 'the script'} now, and the version you have now is backed up first.`
          : 'Backups are kept as you work. Opening one makes a separate film, so nothing you have now changes.'}
      </p>
      {session && backups && mine.length === 0 && <p className="empty">There are no backups of this film yet.</p>}
      {!session && backups?.length === 0 && <p className="empty">There are no backups yet.</p>}
      {mine.length > 0 && <ul className="backups">{mine.map((copy) => row(copy, true))}</ul>}
      {others.size > 0 && !isAll && (
        <button onClick={() => setIsAll(true)}>Show backups of {formatCount(others.size, 'other film')}</button>
      )}
      {isAll &&
        [...others.values()].map((copies) => (
          <section key={copies[0]!.projectId} aria-label={copies[0]!.projectName}>
            <h3>{copies[0]!.projectName}</h3>
            <ul className="backups">{copies.map((copy) => row(copy, false))}</ul>
          </section>
        ))}
      <footer>
        <label className="inline">
          Storage limit
          <select
            value={backupLimitMB}
            onChange={(event) => app.changePreferences({ backupLimitMB: Number(event.target.value) })}
          >
            {limits.map(([limit, name]) => (
              <option key={limit} value={limit}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <span className="spring" />
        <button onClick={onClose}>Close</button>
      </footer>
    </Dialog>
  );
}
