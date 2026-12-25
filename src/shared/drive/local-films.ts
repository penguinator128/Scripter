/** A film on this device. */
export interface LocalFilm {
  id: string;
  /** Stands for its file. Its card on the first screen has the same one. */
  key: string;
  /** What its file is called. */
  name: string;
  /** The version that's in its file. */
  revision: string;
  editedAt: number;
  /** Whether it's with your others, not in a folder of its own such as on an SSD. */
  isInFolder: boolean;
  /** Its drive isn't plugged in. */
  isAway: boolean;
}

/** The films on this device. The desktop app and the website each keep them their own way. */
export interface LocalFilms {
  list(): Promise<LocalFilm[]>;
  /** A film as one file, or null if it isn't there any more. */
  read(film: LocalFilm): Promise<Uint8Array | null>;
  /** Puts a film with your others, under that name or one like it if it's taken. */
  add(name: string, bytes: Uint8Array): Promise<{ key: string; name: string }>;
  /**
   * Swaps in another version of a film, once the one that's here is in Backups. It leaves the film
   * alone if it isn't the version it should be ("changed"), or it's open here ("open") or in another
   * tab ("busy").
   */
  replace(film: LocalFilm, bytes: Uint8Array): Promise<'done' | 'changed' | 'open' | 'busy'>;
  /** Gives a film another name, or one like it if it's taken. Null if it's open, so it has to wait. */
  rename(film: LocalFilm, name: string): Promise<{ key: string; name: string } | null>;
  backUp(film: { id: string; name: string }, bytes: Uint8Array): Promise<void>;
  /** Moves a film to the Bin, or to Backups on the website. */
  remove(film: LocalFilm): Promise<void>;
  /** Says what went wrong with a file, in plain English. */
  explain(error: unknown): string;
}
