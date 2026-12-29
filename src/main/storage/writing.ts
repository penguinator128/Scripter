import { readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { addWriting, mergeWriting, readDays, type WritingDays } from '../../shared/writing/days';
import { safeWrite } from './safe-write';

/**
 * What you've written each day, for your goals and stats. It has a file of its own, so it's never in a
 * film and never goes to Google Drive.
 */
export class WritingFile {
  #days: WritingDays | null = null;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly path: string) {}

  get days(): WritingDays {
    if (!this.#days) {
      try {
        this.#days = readDays(JSON.parse(readFileSync(this.path, 'utf8')));
      } catch {
        this.#days = {};
      }
    }
    return this.#days;
  }

  /** Everything so far as it's written down, for a backup. Null when there isn't anything. */
  get text(): string | null {
    return Object.keys(this.days).length > 0 ? JSON.stringify(this.days) : null;
  }

  add(more: WritingDays): Promise<void> {
    return this.#change(addWriting(this.days, more));
  }

  /** Puts back any days from a copy that aren't here any more. */
  bringBack(text: string): Promise<void> {
    return this.#change(mergeWriting(this.days, readDays(JSON.parse(text))));
  }

  forget(): Promise<void> {
    this.#days = {};
    return this.#inTurn(() => rm(this.path, { force: true }));
  }

  /** Waits until everything so far is on the disk. */
  async finish(): Promise<void> {
    await this.#queue;
  }

  #change(days: WritingDays): Promise<void> {
    this.#days = days;
    return this.#inTurn(() => safeWrite(this.path, JSON.stringify(days)));
  }

  /** It's only for looking back on, so a full disk never gets in the way of writing. */
  #inTurn(work: () => Promise<void>): Promise<void> {
    const result = this.#queue.then(work).catch(() => {});
    this.#queue = result;
    return result;
  }
}
