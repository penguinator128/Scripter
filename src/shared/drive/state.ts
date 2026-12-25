import type { Parts } from '../film/parts';
import type { DriveAccount } from './google-drive';
import type { DriveProblem } from './problems';

export type DriveStatus = 'synced' | 'syncing' | 'offline' | 'attention';

/** When a version was last changed, and what on. */
export interface Changed {
  at: number;
  /** Such as "Mac". Empty when it isn't known. */
  on: string;
}

/** Something about one film that only you can decide, or that has to be put right first. */
export type FilmTrouble =
  /** It was changed in both places. `version` is which one in Google Drive, so you only ever choose about the one you've seen. */
  | { kind: 'conflict'; version: string; here: Changed; there: Changed }
  /** It was synced, but it's been deleted from Google Drive. */
  | { kind: 'deleted' }
  | { kind: 'problem'; message: string };

export interface FilmInDrive {
  id: string;
  /** The key of its card on the first screen. */
  key: string;
  name: string;
  /**
   * "off" is only on this device, because that's what you've chosen, and "copy" is another copy of a
   * film that's synced already. "newer" is open, and there's a newer version ready to swap in.
   */
  status: DriveStatus | 'off' | 'copy' | 'away' | 'newer';
  /** Whether there's a version of it in Google Drive already, even if it isn't the newest. */
  isThere: boolean;
  trouble: FilmTrouble | null;
}

/** A film that's only in Google Drive, because you've taken it off this device, or it can't be opened here. */
export interface FilmElsewhere {
  id: string;
  name: string;
  editedAt: number;
  problem: string | null;
}

/** Everything the window shows about Google Drive. */
export interface DriveState {
  /** Who's signed in. Null when nobody is. */
  account: DriveAccount | null;
  /** Waiting for you to finish signing in, on Google's page. */
  isSigningIn: boolean;
  status: DriveStatus;
  /** What's stopping all of it, if something is. */
  problem: { kind: DriveProblem; message: string } | null;
  lastSynced: number | null;
  films: FilmInDrive[];
  elsewhere: FilmElsewhere[];
  /** How many films are on their way here. */
  coming: number;
  /** Goes up each time something from Google Drive changes a film here, so the first screen knows to look again. */
  changes: number;
}

export const signedOut: DriveState = {
  account: null, isSigningIn: false, status: 'synced', problem: null, lastSynced: null, films: [], elsewhere: [], coming: 0, changes: 0,
};

/**
 * What you'd like when a film was changed in both places: the one here, the one in Google Drive, or
 * both. When it's gone from Google Drive: put it back, keep it only here, or take it away here too.
 */
export type Settled = 'here' | 'there' | 'both' | 'put-back' | 'keep-here' | 'remove-here';

export type LookResult = { kind: 'read'; here: Parts; there: Parts; version: string } | { kind: 'problem'; message: string };

/** What the window can ask for. The desktop app and the website each have their own way of doing it. */
export interface DriveBridge {
  /** Gives back a message if it didn't work, or null if it did or you changed your mind. */
  signIn(): Promise<string | null>;
  cancelSignIn(): void;
  /** Opens Google's page again, in case you closed it. */
  openSignIn(): void;
  /** Forgets who you are on this device. Every film stays, here and in Google Drive. */
  signOut(): Promise<void>;
  /** Looks at both places now, and brings them into step. */
  sync(): Promise<void>;
  /** You've come back to the window, or the internet has come back. */
  wake(): void;
  /** Keeps a film in Google Drive from now on, or only on this device. */
  keep(film: string, isOn: boolean): Promise<void>;
  /** Both versions of a film that was changed in both places. */
  look(film: string): Promise<LookResult>;
  /** Your answer about a film, and which version in Google Drive you saw. Gives back a message if it couldn't be done. */
  settle(film: string, answer: Settled, version?: string): Promise<string | null>;
  /** Shows your films in Google Drive, in your web browser. */
  showFolder(): void;
  onState(listener: (state: DriveState) => void): void;
}
