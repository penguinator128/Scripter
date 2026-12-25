import { productName } from '../../../../package.json';
import type { DriveState } from '../../../shared/drive/state';
import { isWebsite } from '../../../shared/platform';
import { thisDevice } from '../../drive';
import { BadgeWords, SigningIn, SignInButton, Troubles } from '../DriveParts';
import { type Details, type Row, type Section, switchFor } from './rows';

/** Signing in with Google, and how it's going. It's only here once the app has an ID to sign in with. */
export function accountSection({ app, preferences, change }: Details, state: DriveState): Section {
  const drive = app.drive!;
  const { account, films, isSigningIn } = state;
  const badge = drive.badge;
  const signedIn: Row[] = [
    {
      name: 'Signed in as',
      words: 'google account email name who',
      control: account && <Person {...account} />,
    },
    {
      name: 'Your films',
      hint: badge?.text,
      words: 'google drive sync status synced last',
      control: badge && (
        <span className="inline">
          <BadgeWords badge={badge} />
          {badge.fix && state.problem && !isSigningIn && <button onClick={badge.fix.run}>{badge.fix.name}</button>}
          <button disabled={state.status === 'syncing' && !state.problem} onClick={() => void drive.syncNow()}>
            Sync Now
          </button>
        </span>
      ),
    },
    {
      name: 'Films that need you',
      isHidden: !films.some(({ trouble }) => trouble),
      isWide: true,
      control: <Troubles app={app} />,
    },
    {
      name: 'Keep new films in Google Drive',
      hint: isWebsite
        ? 'Otherwise they’re only in this browser until you say.'
        : 'The ones in your projects folder. Films you keep anywhere else, such as on an SSD, stay there until you say.',
      words: 'google sync automatically new',
      control: switchFor(preferences.keepInDrive, (keepInDrive) => change({ keepInDrive })),
    },
    {
      name: `Your ${productName} folder`,
      hint: `${productName} only sees the files it puts there itself. To add another, open it here instead.`,
      words: 'google drive open web browser',
      control: <button onClick={() => drive.bridge.showFolder()}>Open in Google Drive</button>,
    },
    {
      name: 'Sign out',
      hint: `This never deletes a film. They all stay on ${thisDevice}, and in your Google Drive.`,
      words: 'google log out account leave',
      control: <button onClick={() => void drive.signOut()}>Sign Out</button>,
    },
  ];
  const signedOut: Row[] = [
    {
      name: 'Sign in',
      hint: isWebsite ? 'Google asks who you are in a window of its own.' : 'Google asks who you are in your web browser.',
      words: 'google drive log in account sync',
      control: <SignInButton drive={drive} />,
    },
  ];
  const waiting: Row = { name: 'Signing in', control: <SigningIn drive={drive} /> };
  return {
    id: 'account',
    name: 'Account',
    icon: 'character',
    usual: {},
    groups: [
      {
        name: 'Google Drive',
        scope: 'app',
        note: account
          ? `There’s always a full copy of each film on ${thisDevice}, so everything works without the internet.`
          : `Keep your films in a ${productName} folder in your own Google Drive, and the same ones open on your Mac, your PC and the website. ${productName} can only see the files it makes itself. There’s always a full copy here, so everything still works without the internet, and you never have to sign in.`,
        rows: [...(isSigningIn ? [waiting] : []), ...(account ? signedIn : isSigningIn ? [] : signedOut)],
      },
    ],
  };
}

function Person({ name, email }: { name: string; email: string }) {
  const initials = (name || email)
    .split(/\s+/)
    .map((word) => [...word][0] ?? '')
    .filter((_letter, index, all) => index === 0 || index === all.length - 1)
    .join('')
    .toUpperCase();
  return (
    <span className="drive-person">
      <span className="initials" aria-hidden="true">
        {initials}
      </span>
      <span>
        {name || email}
        {name && <small>{email}</small>}
      </span>
    </span>
  );
}
