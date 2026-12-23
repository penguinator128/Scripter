import { type Preferences, readPreferences } from '../shared/preferences';

const place = 'settings';

/** Your settings, kept where they're written at once, so closing the tab can't lose the last one. */
export function readSettings(): Preferences {
  try {
    return readPreferences(JSON.parse(localStorage.getItem(place) ?? 'null'));
  } catch {
    return readPreferences(null);
  }
}

/** Changes only what's different, so another tab's changes stay. */
export function changeSettings(change: Partial<Preferences>): Preferences {
  const now = { ...readSettings(), ...change };
  try {
    localStorage.setItem(place, JSON.stringify(now));
  } catch {
    // They still work until the tab closes.
  }
  return now;
}
