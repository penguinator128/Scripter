import { productName } from '../../package.json';
import { FilmFileError } from '../shared/film/file';

/** Says what went wrong with a film in this browser, in plain English. */
export function explain(error: unknown): string {
  if (error instanceof FilmFileError) return error.message;
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'There’s no room left for this website on your device. Make some space, then try again.';
  }
  if (error instanceof DOMException && error.name === 'InvalidStateError') {
    return `A newer version of ${productName} is open in another tab. Reload this page to carry on.`;
  }
  return `That didn’t work (${error instanceof Error ? error.message : error}).`;
}
