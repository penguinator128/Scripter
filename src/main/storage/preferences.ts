import { readFileSync } from 'node:fs';
import { type Preferences, readPreferences } from '../../shared/preferences';
import { safeWrite } from './safe-write';

/** Settings for the app itself. Anything unreadable goes back to normal instead of stopping the app. */
export class PreferenceFile {
  /** What was in the file when the app started, before anything changed it. Null when there wasn't one. */
  readonly asFound: string | null;
  #current: Preferences;
  #queue: Promise<void> = Promise.resolve();
  /** The next time they're written, when that hasn't started yet. */
  #next: Promise<void> | null = null;

  constructor(readonly path: string) {
    this.asFound = this.#read();
    this.#current = readPreferences(parse(this.asFound));
  }

  get current(): Preferences {
    return this.#current;
  }

  /** Several changes in a row, such as dragging a slider, are written together. That way a slow disk can't fall behind. */
  change(change: Partial<Preferences>): Promise<void> {
    this.#current = { ...this.#current, ...change };
    if (!this.#next) {
      this.#next = this.#queue.then(() => {
        this.#next = null;
        return safeWrite(this.path, JSON.stringify(this.#current, null, 2)).catch(() => {});
      });
      this.#queue = this.#next;
    }
    return this.#next;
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
