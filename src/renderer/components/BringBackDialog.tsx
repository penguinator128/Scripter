import { useEffect, useState } from 'react';
import { isWebsite } from '../../shared/platform';
import type { BackedUpFilm, BackupSet } from '../../shared/updates/state';
import type { App } from '../app';
import { wantedText } from '../updates';
import { Dialog } from './Dialog';
import { formatDay } from './format';
import { setName } from './settings/updates';

const nowWords: Record<BackedUpFilm['now'], string> = {
  same: 'Just the same now',
  changed: 'Changed since',
  gone: 'Not here any more',
  damaged: 'Can’t be opened now',
};

/** Chooses what to bring back from a backup made before an update. */
export function BringBackDialog({ app, set, onClose }: { app: App; set: BackupSet; onClose: () => void }) {
  const [films, setFilms] = useState<BackedUpFilm[] | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [settings, setSettings] = useState(false);
  const [problem, setProblem] = useState(false);
  const { bridge } = app.updates;
  useEffect(() => {
    // What's in the film that's open has to be in its file, to compare them.
    void Promise.resolve(app.session.value?.save())
      .then(() => bridge.lookInSet(set.key))
      .then((found) => {
        setFilms(found);
        // The ones that need it most are ticked to start with.
        setChosen(new Set(found.filter(({ now }) => now === 'gone' || now === 'damaged').map(({ file }) => file)));
      })
      .catch(() => setProblem(true));
  }, [app, bridge, set]);

  const different = films?.filter(({ now }) => now !== 'same') ?? [];
  const isAll = different.length > 0 && different.every(({ file }) => chosen.has(file));
  const tick = (file: string, isOn: boolean) => setChosen(new Set(isOn ? [...chosen, file] : [...chosen].filter((one) => one !== file)));
  // Capitals, like every other button.
  const what = wantedText(chosen.size, settings).replace(/\b(?!and\b)[a-z]/g, (letter) => letter.toUpperCase());

  return (
    <Dialog title="Bring Back a Backup" className="bring-back" onClose={onClose}>
      <p>
        {setName(set)}, on {formatDay(set.madeAt)}. Choose what goes back to how it was then. What you have now is kept
        first, so you can undo this. Films you’ve made since are left alone.
      </p>
      {problem && <p className="warning" role="alert">That backup couldn’t be read. It may have been moved or deleted.</p>}
      {!films && !problem && <p className="quiet">Comparing it with what you have now…</p>}
      {films && (
        <div className="bring-back-list">
          {different.length > 1 && (
            <label className="inline">
              <input type="checkbox" checked={isAll} onChange={() => setChosen(new Set(isAll ? [] : different.map(({ file }) => file)))} />
              <b>Every film that’s different now</b>
            </label>
          )}
          <ul>
            {films.map(({ file, name, editedAt, now }) => (
              <li key={file}>
                <label className="inline">
                  <input type="checkbox" checked={chosen.has(file)} disabled={now === 'same'} onChange={(event) => tick(file, event.target.checked)} />
                  <span>
                    {name}
                    <small>{editedAt > 0 ? `Edited ${formatDay(editedAt)} · ${nowWords[now]}` : nowWords[now]}</small>
                  </span>
                </label>
              </li>
            ))}
            {set.hasSettings && (
              <li>
                <label className="inline">
                  <input type="checkbox" checked={settings} onChange={(event) => setSettings(event.target.checked)} />
                  <span>
                    Your settings
                    <small>Colours, shortcuts, workspaces and everything else in Settings</small>
                  </span>
                </label>
              </li>
            )}
          </ul>
          {films.length === 0 && <p className="quiet">There weren’t any films then.</p>}
        </div>
      )}
      <footer>
        {!isWebsite && <button onClick={() => bridge.showSet(set.key)}>Show in Folder</button>}
        <span className="spring" />
        <button onClick={onClose}>Cancel</button>
        <button className="main" disabled={!what} onClick={() => void app.updates.bringBack(set, { films: [...chosen], settings })}>
          Bring Back {what}
        </button>
      </footer>
    </Dialog>
  );
}
