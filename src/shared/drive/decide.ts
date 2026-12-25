/** What's remembered about a film from the last time it was the same in both places. */
export interface FilmNote {
  /** Its file in Google Drive. */
  file: string;
  /** The version that was in both. */
  revision: string;
  /** What it was called in each place. They can be different, because two films in one folder can't share a name. */
  nameHere: string;
  nameThere: string;
  /** Which file it was here. */
  key: string;
}

export interface Sides {
  /** The version here, or null when it isn't here. */
  here: { revision: string } | null;
  /** The version in Google Drive, or null when it isn't there, or it's in the bin. */
  there: { file: string; revision: string } | null;
  note: FilmNote | null;
  /** Whether it should be in both places. */
  isKept: boolean;
}

export type Step =
  /** It's only meant to be in one place. */
  | 'leave'
  /** They're the same, and that's already been noted. */
  | 'same'
  /** They're the same, but that's news. */
  | 'note'
  | 'upload'
  | 'download'
  /** Swaps in the newer one from Google Drive, once the one here is in Backups. */
  | 'replace'
  /** Each has changes the other doesn't, so you choose. */
  | 'conflict'
  /** It was in Google Drive, but it's been deleted from there, so you choose. */
  | 'deleted'
  /** It isn't anywhere any more. */
  | 'forget';

/**
 * What to do about one film. Versions have no order of their own, so the only way to know which is
 * newer is that one of them hasn't changed since the two were last the same.
 */
export function nextStep({ here, there, note, isKept }: Sides): Step {
  if (!here && !there) return 'forget';
  if (!isKept) return 'leave';
  if (!here) return 'download';
  if (!there) return note ? 'deleted' : 'upload';
  const isSameFile = note?.file === there.file;
  if (here.revision === there.revision) return isSameFile && note.revision === here.revision ? 'same' : 'note';
  // The one here was made from the one there.
  if (note?.revision === there.revision) return 'upload';
  // Only true of the file that was noted. Another one could have come from anywhere, even an older copy.
  if (isSameFile && note.revision === here.revision) return 'replace';
  return 'conflict';
}
