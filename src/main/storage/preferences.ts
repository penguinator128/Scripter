import { readFileSync } from 'node:fs';
import { defaultPreferences, type Preferences } from '../../shared/preferences';
import { safeWrite } from './safe-write';

/** Settings for the app itself. Anything unreadable goes back to normal instead of stopping the app. */
export class PreferenceFile {
  #current: Preferences;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly path: string) {
    this.#current = { ...defaultPreferences, ...this.#read() };
  }

  get current(): Preferences {
    return this.#current;
  }

  change(change: Partial<Preferences>): Promise<void> {
    this.#current = { ...this.#current, ...change };
    const contents = JSON.stringify(this.#current, null, 2);
    const result = this.#queue.then(() => safeWrite(this.path, contents));
    this.#queue = result.catch(() => {});
    return result.catch(() => {});
  }

  #read(): Partial<Preferences> {
    try {
      const saved = JSON.parse(readFileSync(this.path, 'utf8')) as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(defaultPreferences)
          .filter(([key, normal]) => {
            const value = saved[key];
            return typeof value === typeof normal && Array.isArray(value) === Array.isArray(normal);
          })
          .map(([key]) => [key, saved[key]]),
      );
    } catch {
      return {};
    }
  }
}
