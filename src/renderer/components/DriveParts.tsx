import { useState } from 'react';
import type { DriveState, FilmInDrive } from '../../shared/drive/state';
import { isWebsite } from '../../shared/platform';
import type { App } from '../app';
import { type Badge, type DriveView, statusNames, thisDevice, troubleWords } from '../drive';
import type { Session } from '../session';
import { Store, useStore } from '../store';
import { keepFocus, tip } from './controls';
import { formatCount, formatDay } from './format';
import { Icon, type IconName } from './Icon';
import { type MenuChoice, PopupMenu } from './PopupMenu';

// Everything about Google Drive outside its Settings page. None of it's here until the app has an ID to sign in with.

const nothing = new Store<DriveState | null>(null);

/** Null until Google Drive has been set up. */
export const useDrive = (app: App): DriveState | null => useStore<DriveState | null>(app.drive?.state ?? nothing);

const icons: Record<Badge['status'], IconName> = {
  synced: 'synced', syncing: 'syncing', offline: 'offline', attention: 'warning', here: 'cloud',
};

/** The same badge, only to read. */
export const BadgeWords = ({ badge: { status } }: { badge: Badge }) => (
  <span className="drive-badge" data-status={status}>
    <Icon name={icons[status]} />
    {status !== 'here' && statusNames[status]}
  </span>
);

/** Synced, Syncing, Offline or Needs attention. Clicking it says more, and what you can do. */
function BadgeButton({ drive, badge, choices }: { drive: DriveView; badge: Badge; choices: MenuChoice[] }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const { status, text, fix } = badge;
  const name = status === 'here' ? `Only on ${thisDevice}` : statusNames[status];
  return (
    <>
      <button
        className="drive-badge"
        data-status={status}
        aria-label={`Google Drive: ${name}`}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        onMouseDown={keepFocus}
        onClick={(event) => {
          const { left, bottom } = event.currentTarget.getBoundingClientRect();
          setMenu({ x: left, y: bottom + 2 });
        }}
        {...tip(name, text)}
      >
        <Icon name={icons[status]} />
        {status !== 'here' && name}
      </button>
      {menu && (
        <PopupMenu
          label="Google Drive"
          {...menu}
          message={text}
          choices={[
            ...(fix ? [fix] : []),
            { name: 'Sync Now', isOff: status === 'here', run: () => void drive.syncNow() },
            { name: 'Open My Google Drive Folder', run: () => drive.bridge.showFolder() },
            ...choices,
          ]}
          onClose={() => setMenu(null)}
        />
      )}
    </>
  );
}

const accountChoice = (app: App): MenuChoice => ({
  name: 'Account…', separate: true, run: () => app.dialog.set({ kind: 'settings', section: 'account' }),
});

/** For keeping a film in Google Drive, or only on this device. */
export function keepChoice(app: App, film: { id: string; key: string; name: string }): MenuChoice | null {
  const { drive } = app;
  if (!drive?.state.value.account) return null;
  const isKept = drive.isKept(film.key);
  return {
    name: 'Keep in Google Drive',
    isTicked: isKept,
    isOff: drive.filmAt(film.key)?.status === 'copy',
    separate: true,
    run: () => void drive.keep(film, !isKept),
  };
}

/** How the film that's open is going. */
export function FilmDrive({ app, session }: { app: App; session: Session }) {
  useDrive(app);
  const key = useStore(session.key);
  const name = useStore(session.name);
  const badge = app.drive?.badgeFor(key);
  if (!badge) return null;
  const keep = keepChoice(app, { id: session.id, key, name });
  return <BadgeButton drive={app.drive!} badge={badge} choices={[...(keep ? [keep] : []), accountChoice(app)]} />;
}

/** Signing in from the first screen, or how all your films are going once you have. */
export function HomeDrive({ app }: { app: App }) {
  const state = useDrive(app);
  if (!state) return null;
  const { drive } = app;
  if (state.isSigningIn) return <SigningIn drive={drive!} />;
  const badge = drive!.badge;
  if (!badge) return <SignInButton drive={drive!} />;
  const needsSignIn = badge.fix && state.problem;
  return (
    <>
      <BadgeButton drive={drive!} badge={badge} choices={[accountChoice(app)]} />
      {needsSignIn && <button onClick={badge.fix!.run}>{badge.fix!.name}</button>}
    </>
  );
}

export function SignInButton({ drive }: { drive: DriveView }) {
  return (
    <button
      className="tool with-text"
      onClick={() => void drive.signIn()}
      {...tip('Sign in with Google', 'Keeps your films in your own Google Drive, so they open on your other devices too. It’s up to you.')}
    >
      <Icon name="cloud" />
      Sign in with Google
    </button>
  );
}

/** While you're on Google's page. */
export function SigningIn({ drive }: { drive: DriveView }) {
  return (
    <span className="signing-in" role="status">
      Carry on in {isWebsite ? 'Google’s window' : 'your web browser'}…
      <button onClick={() => drive.bridge.openSignIn()}>Open It Again</button>
      <button onClick={() => drive.bridge.cancelSignIn()}>Cancel</button>
    </span>
  );
}

/** The films that need you, on the first screen. */
export function FilmsToSort({ app }: { app: App }) {
  const count = useDrive(app)?.films.filter(({ trouble }) => trouble).length ?? 0;
  if (count === 0) return null;
  return (
    <section className="advice" aria-label="Films that need you">
      <h2>{count === 1 ? 'A film needs you' : 'Some films need you'}</h2>
      <Troubles app={app} />
    </section>
  );
}

/** Each film that needs you, with a way to put it right. */
export function Troubles({ app }: { app: App }) {
  const troubled = useDrive(app)?.films.filter(({ trouble }) => trouble) ?? [];
  // Ones that have all gone from Google Drive can be sorted out together.
  const gone = troubled.filter(({ trouble }) => trouble!.kind === 'deleted');
  const rows: { films: FilmInDrive[]; text: string }[] = [
    ...troubled.filter(({ trouble }) => trouble!.kind !== 'deleted').map((film) => ({ films: [film], text: textFor(film) })),
    ...(gone.length > 1
      ? [{ films: gone, text: `${formatCount(gone.length, 'film')} were deleted from Google Drive. They’re still on ${thisDevice}.` }]
      : gone.map((film) => ({ films: [film], text: textFor(film) }))),
  ];
  return (
    <ul className="drive-troubles">
      {rows.map(({ films, text }) => (
        <li key={films.map(({ key }) => key).join()}>
          <span>{text}</span>
          <button onClick={() => void app.drive!.choose(films)}>{films[0]!.trouble!.kind === 'problem' ? 'Try Again' : 'Choose What to Do…'}</button>
        </li>
      ))}
    </ul>
  );
}

/** Problems with one film don't say which one, so its name goes first. */
const textFor = (film: FilmInDrive) => (film.trouble?.kind === 'problem' ? `“${film.name}”: ${film.trouble.message}` : troubleWords(film));

/** A small cloud on a film's card, when it's in Google Drive as well. */
export function CardDrive({ app, filmKey }: { app: App; filmKey: string }) {
  useDrive(app);
  const badge = app.drive?.badgeFor(filmKey);
  if (!badge || badge.status === 'here' || !app.drive!.filmAt(filmKey)) return null;
  const name = statusNames[badge.status];
  return (
    <span className="card-drive" data-status={badge.status} role="img" aria-label={`Google Drive: ${name}`} {...tip(name, badge.text)}>
      <Icon name={icons[badge.status]} />
    </span>
  );
}

/** Films that aren't on this device, because you've taken them off it, or they can't be opened here. */
export function FilmsElsewhere({ app }: { app: App }) {
  const state = useDrive(app);
  if (!state || state.elsewhere.length === 0) return null;
  const { drive } = app;
  return (
    <details className="home-elsewhere" open={state.elsewhere.some(({ problem }) => problem) || undefined}>
      <summary>Only in Google Drive ({state.elsewhere.length})</summary>
      <ul>
        {state.elsewhere.map((film) => (
          <li key={film.id}>
            <span>
              {film.name}
              <small>{film.problem ?? (film.editedAt ? formatDay(film.editedAt) : '')}</small>
            </span>
            {!film.problem && (
              <button aria-label={`Download ${film.name}`} onClick={() => void drive!.keep(film, true)}>
                Download
              </button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Whether a film's words are only on this device, for the website to say so. */
export function useIsOnlyHere(app: App, key: string): boolean {
  useDrive(app);
  return !(app.drive?.isKept(key) && app.drive.isThere(key));
}
