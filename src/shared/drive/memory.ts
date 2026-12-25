import type { FilmNote } from './decide';
import type { DriveAccount, DriveFile, FilmLabel } from './google-drive';

/** What's remembered for one Google account. */
export interface AccountNotes {
  films: Record<string, FilmNote>;
  /** The films you've said about: whether each one's kept in Google Drive too. */
  choices: Record<string, boolean>;
  /** Files to put in Google Drive's bin, once it can be reached. */
  toBin: string[];
  /** For films changed in both places: which version from Google Drive is in Backups. */
  backedUp: Record<string, string>;
  /** Uploads that still have to be checked, in case another computer's came in at the same moment. */
  unchecked: Record<string, { file: string; before: string; mine: string }>;
  /** Versions from other computers that were written over like that, until you've chosen. */
  lost: Record<string, { file: string; head: string; label: FilmLabel }>;
}

/** What's kept on this device about Google Drive. There's nothing here to sign in with. */
export interface DriveMemory {
  account: DriveAccount | null;
  lastSynced: number | null;
  /** Kept after signing out, so signing in again carries on from the same place. */
  accounts: Record<string, AccountNotes>;
}

export interface MemoryStore {
  read(): DriveMemory;
  /** Changes it in one go, so nothing another tab has just written is lost. */
  change(change: (memory: DriveMemory) => void): void;
}

export const noMemory = (): DriveMemory => ({ account: null, lastSynced: null, accounts: {} });
export const noNotes = (): AccountNotes => ({ films: {}, choices: {}, toBin: [], backedUp: {}, unchecked: {}, lost: {} });

/** Notes that a film here is the same as its file in Google Drive. */
export function noteFilm(notes: AccountNotes, id: string, here: { key: string; name: string }, file: DriveFile, revision: string): void {
  const before = notes.films[id];
  const names = before?.file === file.id ? before : { nameHere: here.name, nameThere: file.name };
  notes.films[id] = { file: file.id, revision, nameHere: names.nameHere, nameThere: names.nameThere, key: here.key };
  delete notes.backedUp[id];
}

export function forgetFilm(notes: AccountNotes, id: string): void {
  for (const kind of ['films', 'backedUp', 'unchecked', 'lost'] as const) delete notes[kind][id];
}
