import { readFileSync } from 'node:fs';
import { type Preferences, readPreferences } from '../../shared/preferences';
import { safeWrite } from './safe-write';

/** Settings for the app itself. Anything unreadable goes back to normal instead of stopping the app. */
export class PreferenceFile {
  #current: Preferences;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly path: string) {
    this.#current = readPreferences(this.#read());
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

  /** Waits until every change so far is on the disk. */
  async finish(): Promise<void> {
    await this.#queue;
  }

  #read(): unknown {
    try {
      return JSON.parse(readFileSync(this.path, 'utf8'));
    } catch {
      return null;
    }
  }
}
