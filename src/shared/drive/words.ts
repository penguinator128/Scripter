import type { Changed } from './state';

/** Where something was changed, such as "on your Mac". */
export const placeWords = ({ on }: Pick<Changed, 'on'>): string =>
  on === '' ? 'somewhere else' : on === 'website' ? 'on the website' : `on your ${on}`;

/** Said once a newer version of the film that's open has been swapped in. */
export const swappedIn = (title: string, on: string): string =>
  `“${title}” was changed ${placeWords({ on })}, so this is the newest version. The one from before is in Backups.`;
