import { useEffect, useState } from 'react';
import type { FolderName, Places } from '../../../shared/bridge';
import { exportNameFor, nameParts } from '../../../shared/film/names';
import { isWebsite } from '../../../shared/platform';
import type { App } from '../../app';
import { useStore } from '../../store';
import { formatCount, formatSize } from '../format';
import { buttonsFor, choiceOf, type Details, type Section, startingWith, switchFor } from './rows';

export function filesSection({ app, preferences, change }: Details): Section {
  return {
    id: 'files',
    name: 'Files & Saving',
    icon: 'folder',
    usual: startingWith(
      'openLast', 'openAtPlace', 'autosave', 'copyReminders', 'backupEvery', 'backupCount', 'backupLimitMB', 'exportName',
    ),
    keeps: 'Your folders stay as they are.',
    groups: [
      {
        name: 'Your films',
        scope: 'app',
        rows: [
          {
            name: 'Main projects folder',
            hint: 'New films go here. The ones you’ve made stay where they are.',
            words: 'root directory location save where choose change',
            isHidden: isWebsite,
            isWide: true,
            control: <Folder name="projects" />,
          },
          {
            name: 'Where your films are',
            words: 'folder location storage browser',
            isHidden: !isWebsite,
            isWide: true,
            control: <InThisBrowser isInDrive={Boolean(app.drive?.state.value.account)} />,
          },
          {
            name: 'When Scripter opens',
            words: 'start launch home last film',
            control: buttonsFor(
              preferences.openLast ? 'last' : 'home',
              [
                ['home', 'Show the First Screen'],
                ['last', 'Open My Last Film'],
              ],
              (what) => change({ openLast: what === 'last' }),
            ),
          },
          {
            name: 'Open scripts where I left off',
            hint: 'Otherwise they open at the top.',
            words: 'cursor place position',
            control: switchFor(preferences.openAtPlace, (openAtPlace) => change({ openAtPlace })),
          },
        ],
      },
      {
        name: 'Saving',
        scope: 'app',
        rows: [
          {
            name: 'Autosave',
            hint: preferences.autosave
              ? 'How often your film’s own file is written. A safety copy is still kept every second.'
              : 'Your film’s own file is written within a second of every change.',
            words: 'timing how often seconds',
            isHidden: isWebsite,
            control: choiceOf(
              preferences.autosave,
              [
                [0, 'Straight away'],
                [10, 'Every 10 seconds'],
                [30, 'Every 30 seconds'],
                [60, 'Every minute'],
                [300, 'Every 5 minutes'],
              ],
              (autosave) => change({ autosave }),
            ),
          },
          {
            name: 'Remind me to download a copy',
            hint: 'If one hasn’t been kept anywhere else for a while.',
            words: 'safe browser backup',
            isHidden: !isWebsite,
            control: switchFor(preferences.copyReminders, (copyReminders) => change({ copyReminders, remindAfter: 0 })),
          },
        ],
      },
      {
        name: 'Backups',
        scope: 'app',
        rows: [
          {
            name: 'Keep a backup',
            hint: 'While you’re writing, the version from before is kept.',
            words: 'how often minutes',
            control: choiceOf(
              preferences.backupEvery,
              [
                [1, 'Every minute'],
                [5, 'Every 5 minutes'],
                [15, 'Every 15 minutes'],
                [30, 'Every 30 minutes'],
                [60, 'Every hour'],
              ],
              (backupEvery) => change({ backupEvery }),
            ),
          },
          {
            name: 'How many to keep',
            hint: 'For each film. Older than that, one a day is kept.',
            words: 'number count newest',
            control: choiceOf(
              preferences.backupCount,
              [10, 30, 100, 300].map((count) => [count, `The newest ${count}`] as const),
              (backupCount) => change({ backupCount }),
            ),
          },
          {
            name: 'Most space to use',
            hint: 'The oldest go first. Every film always keeps its newest.',
            words: 'storage limit size disk mb',
            control: choiceOf(preferences.backupLimitMB, limits, (backupLimitMB) => change({ backupLimitMB })),
          },
          {
            name: 'Your backups',
            words: 'where folder restore open find',
            isWide: true,
            control: <Backups app={app} />,
          },
        ],
      },
      {
        name: 'Exports',
        scope: 'app',
        rows: [
          {
            name: 'Export folder',
            hint: 'You can still choose somewhere else each time.',
            words: 'default location pdf where',
            isHidden: isWebsite,
            isWide: true,
            control: <Folder name="exports" />,
          },
          {
            name: 'File names',
            words: 'export name date draft title pdf',
            isWide: true,
            control: <ExportName app={app} />,
          },
        ],
      },
    ],
  };
}

export const limits: [number, string][] = [
  [25, '25 MB'],
  [50, '50 MB'],
  [100, '100 MB'],
  [250, '250 MB'],
  [500, '500 MB'],
  [1000, '1 GB'],
  [5000, '5 GB'],
];

function usePlaces(): [Places | null, refresh: () => void] {
  const [places, setPlaces] = useState<Places | null>(null);
  const refresh = () => void window.bridge.getPlaces().then(setPlaces);
  useEffect(refresh, []);
  return [places, refresh];
}

function Folder({ name }: { name: Exclude<FolderName, 'backups'> }) {
  const [places, refresh] = usePlaces();
  const { bridge } = window;
  if (!places?.folders) return null;
  const path = places.folders[name];
  return (
    <div className="folder">
      <code>{path ?? 'Beside the film'}</code>
      <button onClick={() => void bridge.chooseFolder(name).then((isChosen) => isChosen && refresh())}>Choose…</button>
      {path && <button onClick={() => bridge.showFolder(name)}>Open Folder</button>}
      {path && (
        <button onClick={() => void bridge.resetFolder(name).then(refresh)}>
          {name === 'projects' ? 'Use the Usual Folder' : 'Beside the Film'}
        </button>
      )}
    </div>
  );
}

function InThisBrowser({ isInDrive }: { isInDrive: boolean }) {
  const [places] = usePlaces();
  return (
    <p className="quiet">
      {isInDrive ? 'In this browser, and in your Google Drive if you keep them there' : 'In this browser, on this device only'}
      {places?.used ? `. The website is using about ${formatSize(places.used)}` : ''}. File › Download a Copy puts a film in
      a file you can keep anywhere, or open in the desktop app.
    </p>
  );
}

function Backups({ app }: { app: App }) {
  const [places] = usePlaces();
  if (!places) return null;
  const { count, size } = places.backups;
  return (
    <div className="folder">
      <code>
        {places.folders?.backups ?? 'In this browser'}
        <small>{count === 0 ? 'None yet' : `${formatCount(count, 'backup')}, ${formatSize(size)}`}</small>
      </code>
      <button onClick={() => app.dialog.set({ kind: 'restore-backup', isFromSettings: true })}>Restore One…</button>
      {places.folders && <button onClick={() => window.bridge.showFolder('backups')}>Open Folder</button>}
    </div>
  );
}

const partNames = { title: 'Title', date: 'Date', draft: 'Draft' };

/** The pattern exports are named with, and what that comes out as. */
function ExportName({ app }: { app: App }) {
  const { exportName } = useStore(app.preferences);
  const session = app.session.value;
  const example = session
    ? app.exportName(session)
    : exportNameFor(exportName, { title: 'My Film', draft: 'Second Draft' });
  const add = (part: string) => app.changePreferences({ exportName: `${exportName.trim()}${exportName.trim() ? ' - ' : ''}[${part}]` });
  return (
    <div className="export-name">
      <input
        type="text"
        aria-label="Name for exports"
        value={exportName}
        onChange={(event) => app.changePreferences({ exportName: event.target.value })}
      />
      {nameParts.map((part) => (
        <button key={part} disabled={exportName.toLowerCase().includes(`[${part}]`)} onClick={() => add(part)}>
          Add {partNames[part]}
        </button>
      ))}
      <p className="quiet">
        This gives you <b>{example}.pdf</b>
      </p>
    </div>
  );
}
