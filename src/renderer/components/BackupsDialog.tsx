import { useEffect, useState } from 'react';
import type { CopyInfo } from '../../shared/bridge';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { Dialog } from './Dialog';
import { formatDay, formatSize } from './format';

const limits = [25, 50, 100, 250, 500];

export function BackupsDialog({ app, session, onClose }: { app: App; session: Session; onClose: () => void }) {
  const { backupLimitMB } = useStore(app.preferences);
  const [backups, setBackups] = useState<CopyInfo[] | null>(null);
  const [isAll, setIsAll] = useState(false);
  useEffect(() => {
    void window.bridge.listBackups().then(setBackups);
  }, []);

  const mine = backups?.filter(({ projectId }) => projectId === session.id) ?? [];
  const others = backups?.filter(({ projectId }) => projectId !== session.id) ?? [];
  const row = (copy: CopyInfo, isThisProject: boolean) => (
    <li key={copy.key}>
      <span>
        {formatDay(copy.savedAt)}
        <small>
          {!isThisProject && `${copy.projectName} · `}
          {formatSize(copy.size)}
        </small>
      </span>
      <button onClick={() => void app.restoreBackup(copy.key, isThisProject)}>
        {isThisProject ? 'Restore' : 'Open a Copy'}
      </button>
    </li>
  );

  return (
    <Dialog title="Restore Backup" onClose={onClose}>
      <p>
        Backups are kept as you work. Restoring one replaces what’s in the script now, and the version you have now is
        backed up first.
      </p>
      {backups && mine.length === 0 && <p className="empty">There are no backups of this project yet.</p>}
      <ul className="backups">{mine.map((copy) => row(copy, true))}</ul>
      {others.length > 0 && !isAll && (
        <button onClick={() => setIsAll(true)}>Show backups of other projects ({others.length})</button>
      )}
      {isAll && (
        <>
          <h3>Other projects</h3>
          <ul className="backups">{others.map((copy) => row(copy, false))}</ul>
        </>
      )}
      <footer>
        <label className="inline">
          Storage limit
          <select
            value={backupLimitMB}
            onChange={(event) => {
              app.changePreferences({ backupLimitMB: Number(event.target.value) });
            }}
          >
            {limits.map((limit) => (
              <option key={limit} value={limit}>
                {limit} MB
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
