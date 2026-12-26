import { addWriting, mergeWriting, readDays, type WritingDays } from '../shared/writing/days';

/** What you've written each day, for your goals and stats. It has a place of its own, so it's never in a film. */
const place = 'writing';

export function readWriting(): WritingDays {
  try {
    return readDays(JSON.parse(localStorage.getItem(place) ?? 'null'));
  } catch {
    return {};
  }
}

/** Everything so far as it's written down, for a backup. Null when there isn't anything. */
export function writingText(): string | null {
  const days = readWriting();
  return Object.keys(days).length > 0 ? JSON.stringify(days) : null;
}

function write(days: WritingDays): void {
  try {
    localStorage.setItem(place, JSON.stringify(days));
  } catch {
    // It's only for looking back on, so a full browser never gets in the way of writing.
  }
}

/** Reads it again first, because another tab might have added to it. */
export const noteWriting = (more: WritingDays): void => write(addWriting(readWriting(), more));

/** Puts back any days from a copy that aren't here any more. */
export const bringBackWriting = (text: string): void => write(mergeWriting(readWriting(), readDays(JSON.parse(text))));

export function forgetWriting(): void {
  try {
    localStorage.removeItem(place);
  } catch {
    // There's nothing kept in a browser that won't say.
  }
}
