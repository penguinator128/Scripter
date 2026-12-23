import { type FilmChange, isPicture } from '../shared/film/parts';

const start = 'unsaved ';

interface Note {
  at: number;
  parts: Record<string, string>;
  keep: string[];
}

/**
 * Writes down words that haven't been saved yet, as a tab closes. Saving properly takes a moment that
 * a closing tab might not get, but this is done before the page can go.
 */
export function noteUnsaved(id: string, { parts, keep }: FilmChange): void {
  const words = Object.entries(parts).filter(([name]) => !isPicture(name));
  const texts = Object.fromEntries(words.map(([name, bytes]) => [name, new TextDecoder().decode(bytes)]));
  try {
    localStorage.setItem(start + id, JSON.stringify({ at: Date.now(), parts: texts, keep } satisfies Note));
  } catch {
    // Too big, or not allowed. The usual saving carries on either way.
  }
}

/** Forgets a film's note, once everything up to that time is saved. */
export function clearNote(id: string, savedAt: number): void {
  const note = read(start + id);
  if (note && note.at <= savedAt) localStorage.removeItem(start + id);
}

/** The films with a note, by ID. */
export function notedFilms(): string[] {
  try {
    return Object.keys(localStorage).flatMap((name) => (name.startsWith(start) ? [name.slice(start.length)] : []));
  } catch {
    // Not allowed, so there can't be any.
    return [];
  }
}

export function readNote(id: string): { at: number; change: FilmChange } | null {
  const note = read(start + id);
  if (!note) return null;
  const parts = Object.fromEntries(Object.entries(note.parts).map(([part, text]) => [part, new TextEncoder().encode(text)]));
  return { at: note.at, change: { parts, keep: note.keep } };
}

function read(name: string): Note | null {
  try {
    return JSON.parse(localStorage.getItem(name) ?? 'null') as Note | null;
  } catch {
    return null;
  }
}
