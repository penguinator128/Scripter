import { type ReactNode, useEffect, useState } from 'react';
import { productName } from '../../../../package.json';
import { isWebsite } from '../../../shared/platform';
import type { BackupSet, NewVersion, UpdateState } from '../../../shared/updates/state';
import type { App } from '../../app';
import { whenWords } from '../../drive';
import { wantedText } from '../../updates';
import { Foldaway } from '../controls';
import { formatDate, formatDay, formatSize } from '../format';
import { notesHere, ReleaseNotes } from '../ReleaseNotes';
import { type Details, type Group, type Row, type Section, startingWith, switchFor } from './rows';

/** Finding a new version, letting it in, and getting back to how things were before it. */
export function updatesSection({ app, preferences, change }: Details, state: UpdateState): Section {
  const { newer, problem } = state;
  const { version } = app.info;
  const about: Row[] = newer ? newVersionRows(app, newer, state) : [
    {
      name: `${productName} ${version}`,
      hint: state.lastLooked === null
        ? 'It hasn’t checked for a newer version yet.'
        : `This is the newest version. Last checked ${whenWords(state.lastLooked)}.`,
      words: 'update version new release check',
      control: <CheckNow app={app} isLooking={state.isLooking} />,
    },
  ];
  const groups: Group[] = [
    { name: newer ? 'Update available' : 'Your version', rows: about },
    {
      name: 'Looking for new versions',
      scope: isWebsite ? undefined : 'app',
      note: isWebsite
        ? 'Your browser looks for a newer version of this website by itself. It’s never changed over while a film’s open, unless you say so.'
        : undefined,
      rows: [
        {
          name: 'Look for updates',
          hint: `About once a day, ${productName} asks GitHub if there’s a newer version. Nothing about you or your films is sent, and nothing’s downloaded until you say.`,
          words: 'automatic check internet privacy github',
          isHidden: isWebsite,
          control: switchFor(preferences.lookForUpdates, (lookForUpdates) => change({ lookForUpdates })),
        },
      ],
    },
    {
      name: 'Backups from before each update',
      note: `Every film and your settings, copied just as they were before a new version went in. ${productName} keeps the last few.`,
      rows: [{ name: 'Your backups', words: 'bring back restore undo older before wrong', isWide: true, control: <Sets app={app} /> }],
    },
    {
      name: 'More',
      rows: [
        {
          name: `What’s new in ${version}`,
          words: 'release notes changes version',
          isWide: true,
          isHidden: notesHere.length === 0,
          control: (
            <Foldaway name="Read what’s new" className="notes-here">
              <ReleaseNotes notes={notesHere} />
            </Foldaway>
          ),
        },
        {
          name: 'Every version',
          hint: 'If you’d ever like to go back to an older one. It opens in your web browser.',
          words: 'releases page older previous github download',
          isHidden: isWebsite,
          control: <button onClick={() => app.updates.bridge.openPage('releases')}>Open the Releases Page</button>,
        },
      ],
    },
  ];
  if (problem) about.push({ name: 'Something to know', isWide: true, control: <p className="warning" role="alert">{problem}</p> });
  return {
    id: 'updates',
    name: 'Updates',
    icon: 'update',
    tag: newer ? 'Update available' : undefined,
    usual: isWebsite ? {} : startingWith('lookForUpdates'),
    groups,
  };
}

function CheckNow({ app, isLooking }: { app: App; isLooking: boolean }) {
  return (
    <button disabled={isLooking} onClick={() => void app.updates.bridge.look()}>
      {isLooking ? 'Checking…' : 'Check Now'}
    </button>
  );
}

function newVersionRows(app: App, newer: NewVersion, state: UpdateState): Row[] {
  const { version } = app.info;
  const isSame = newer.version === version;
  const out = newer.at === null ? '' : `It came out on ${formatDate(new Date(newer.at))}. `;
  const steps = stepsFor(app, newer, state.step === 'ready' || state.step === 'installing');
  return [
    {
      name: isSame ? 'A newer version is ready' : `${productName} ${newer.version}`,
      hint: isSame ? 'It has a few small changes.' : `${out}You have ${version}.`,
      words: 'update version new release install download',
      control: <NextStep app={app} newer={newer} state={state} />,
    },
    {
      name: 'What happens next',
      words: 'steps how install',
      isWide: true,
      isHidden: steps.length === 0,
      control: <ol className="update-steps">{steps.map((step, index) => <li key={index}>{step}</li>)}</ol>,
    },
    {
      name: 'What’s new',
      words: 'release notes changes',
      isWide: true,
      isHidden: newer.notes.length === 0,
      control: <ReleaseNotes notes={newer.notes} />,
    },
  ];
}

/** The one thing to do now. */
function NextStep({ app, newer, state }: { app: App; newer: NewVersion; state: UpdateState }) {
  const { updates } = app;
  const { bridge } = updates;
  const { step, progress } = state;
  const { how, size } = newer;
  if (how === 'page') {
    return <button className="main" onClick={() => bridge.openPage('releases')}>Open the Releases Page</button>;
  }
  if (step === 'downloading') {
    return (
      <span className="update-progress">
        <progress value={progress} max={1} aria-label="Downloading" />
        {size === null ? 'On its way…' : <small>{formatSize(progress * size)} of {formatSize(size)}</small>}
        {how !== 'reload' && <button onClick={() => bridge.stopDownload()}>Stop</button>}
      </span>
    );
  }
  if (step === 'idle') {
    return <button className="main" onClick={() => void bridge.download()}>Download{size !== null && ` (${formatSize(size)})`}</button>;
  }
  const names = { installer: 'Back Up and Install', 'disk-image': 'Back Up and Quit', reload: 'Update Now' };
  return (
    <button className="main" disabled={step === 'installing'} onClick={() => void updates.install()}>
      {step === 'installing' ? 'Backing up your films…' : names[how]}
    </button>
  );
}

const guideSteps = (app: App) => (
  <button className="link" onClick={() => app.updates.bridge.openPage('steps')}>Open these steps in your web browser</button>
);

/** What you'll see after pressing the button, so nothing's a surprise. */
function stepsFor(app: App, { how, version }: NewVersion, isHere: boolean): ReactNode[] {
  const download = !isHere && <><b>Download</b>, and then </>;
  if (how === 'installer') {
    return [
      <>Press {download}<b>Back Up and Install</b>. Everything you’ve written is saved and backed up first.</>,
      <>Windows says it doesn’t know {productName}, because it isn’t registered with Microsoft. Choose <b>More info</b>, then <b>Run anyway</b>.</>,
      <>It installs by itself and opens again, right where you left off.</>,
    ];
  }
  if (how === 'disk-image') {
    return [
      <>Press {download}<b>Back Up and Quit</b>. Everything you’ve written is saved and backed up, and the download opens.</>,
      <>In the window that opens, drag {productName} onto <b>Applications</b>, and choose <b>Replace</b>.</>,
      <>Open {productName}. Your Mac says it can’t check it, because it isn’t registered with Apple. Choose <b>Done</b>.</>,
      <>Go to <b>System Settings</b>, then <b>Privacy & Security</b>. Scroll down and choose <b>Open Anyway</b> beside {productName}.</>,
      <>You’ll be right where you left off in version {version}. {guideSteps(app)}, because {productName} closes while you do this.</>,
      <>If your Mac belongs to a school or workplace and won’t open it, their IT team can help.</>,
    ];
  }
  if (how === 'page') return [<>Download the file for your computer there, then open it.</>];
  return [];
}

/** The backups there are, with a way to look in each one. */
function Sets({ app }: { app: App }) {
  const [sets, setSets] = useState<BackupSet[] | null>(null);
  const { bridge } = app.updates;
  // One that's only there to undo with can have nothing in it, when all that did was put a film back.
  useEffect(() => void bridge.listSets().then((found) => setSets(found.filter(({ films, hasSettings }) => films > 0 || hasSettings))), [bridge]);
  if (!sets) return null;
  if (sets.length === 0) return <p className="quiet">There’ll be one here from your next update onwards.</p>;
  return (
    <ul className="settings-list">
      {sets.map((set) => {
        const { key, before, films, hasSettings, madeAt, missed, size } = set;
        return (
          <li key={key} className="set-row">
            <span>
              {setName(set)}
              <small>{[formatDay(madeAt), films > 0 ? wantedText(films, hasSettings) : 'Your settings', formatSize(size)].join(' · ')}</small>
              {missed.length > 0 && before !== null && <small>Couldn’t copy {missed.join(', ')}</small>}
            </span>
            {!isWebsite && <button onClick={() => bridge.showSet(key)}>Show in Folder</button>}
            <button onClick={() => app.dialog.set({ kind: 'bring-back', set, isFromSettings: true })}>Bring Back…</button>
          </li>
        );
      })}
    </ul>
  );
}

export const setName = ({ before, version }: BackupSet): string => {
  if (before === null) return 'Before bringing back a backup';
  return before === version ? 'Before the website was updated' : `Before ${before}`;
};
