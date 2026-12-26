import { readFileSync } from 'node:fs';
import { type Preferences, readPreferences } from '../../shared/preferences';
import { safeWrite } from './safe-write';

/** Settings for the app itself. Anything unreadable goes back to normal instead of stopping the app. */
export class PreferenceFile {
  /** What was in the file when the app started, before anything changed it. Null when there wasn't one. */
  readonly asFound: string | null;
  #current: Preferences;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(readonly path: string) {
    this.asFound = this.#read();
    this.#current = readPreferences(parse(this.asFound));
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

  /** Puts settings back from a copy of their file. */
  async restore(text: string): Promise<Preferences> {
    const found = parse(text);
    if (!found) throw new Error('The settings in that backup are damaged');
    await this.change(readPreferences(found));
    return this.#current;
  }

  #read(): string | null {
    try {
      return readFileSync(this.path, 'utf8');
    } catch {
      return null;
    }
  }
}

function parse(text: string | null): unknown {
  try {
    return JSON.parse(text!);
  } catch {
    return null;
  }
}
